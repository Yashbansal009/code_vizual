"""Full pipeline tests for the Terraform generator — security groups, outputs, destroy."""
import sys
sys.path.insert(0, '/app')

from app.terraform.generator import generate
from app.schemas.architecture import ArchitectureSchema

def make_arch(resources, connections=None, application=None):
    return ArchitectureSchema(**{
        'id': 99, 'provider': 'aws', 'region': 'ap-south-1',
        'resources': resources,
        'connections': connections or [],
        'application': application,
    })

def pos(x=0, y=0):
    return {'x': x, 'y': y}

results = []

# ---- Test 1: EC2 only ----
arch = make_arch([
    {'id': '1', 'name': 'my_server', 'type': 'compute', 'provider_type': 'aws_instance',
     'position': pos(), 'properties': {'instance_type': 't3.micro', 'docker_image': 'nginx:latest'}}
])
tf = generate(arch).files.main_tf
SG_EC2 = 'aws_security_group" "ec2_sg"'
SG_LB  = 'aws_security_group" "lb_sg"'
results.append(('EC2-only: ec2_sg auto-created',               SG_EC2 in tf))
results.append(('EC2-only: lb_sg NOT created (no LB)',         SG_LB not in tf))
results.append(('EC2-only: EC2 has vpc_security_group_ids',    'vpc_security_group_ids' in tf))
results.append(('EC2-only: port 80 open',                      'from_port   = 80' in tf))
results.append(('EC2-only: port 22 open',                      'from_port   = 22' in tf))
results.append(('EC2-only: port 8080 open',                    'from_port   = 8080' in tf))
results.append(('EC2-only: docker user_data injected',         'nginx:latest' in tf))
results.append(('EC2-only: subnet_id set',                     'subnet_id' in tf))
results.append(('EC2-only: VPC auto-provisioned',              'aws_vpc" "main"' in tf))
results.append(('EC2-only: internet gateway created',          'aws_internet_gateway' in tf))

# ---- Test 2: EC2 + ALB ----
arch = make_arch([
    {'id': '1', 'name': 'web_server', 'type': 'compute', 'provider_type': 'aws_instance',
     'position': pos(), 'properties': {'instance_type': 't3.small', 'docker_image': 'myapp:v1'}},
    {'id': '2', 'name': 'load_balancer', 'type': 'load_balancer', 'provider_type': 'aws_lb',
     'position': pos(200, 0), 'properties': {'port': 80}},
], connections=[{'id': 'c1', 'from_': '2', 'to': '1', 'relationship': 'connects'}])
tf = generate(arch).files.main_tf
results.append(('EC2+LB: ec2_sg created',                     SG_EC2 in tf))
results.append(('EC2+LB: lb_sg created',                      SG_LB in tf))
results.append(('EC2+LB: ALB has security_groups attr',       'security_groups    = [aws_security_group.lb_sg.id]' in tf))
results.append(('EC2+LB: target group attachment exists',     'aws_lb_target_group_attachment' in tf))
results.append(('EC2+LB: two subnets for ALB',                'aws_subnet" "subnet_b"' in tf))

# ---- Test 3: EC2 + LB + RDS ----
arch = make_arch([
    {'id': '1', 'name': 'app_server', 'type': 'compute', 'provider_type': 'aws_instance',
     'position': pos(), 'properties': {'instance_type': 't3.medium', 'docker_image': 'app:latest'}},
    {'id': '2', 'name': 'load_balancer', 'type': 'load_balancer', 'provider_type': 'aws_lb',
     'position': pos(200, 0), 'properties': {}},
    {'id': '3', 'name': 'database', 'type': 'database', 'provider_type': 'aws_db_instance',
     'position': pos(0, 200), 'properties': {'engine': 'postgres', 'instance_class': 'db.t3.micro',
                                              'username': 'admin', 'password': 'secret123'}},
])
tf = generate(arch).files.main_tf
results.append(('EC2+LB+RDS: ec2_sg created',                 SG_EC2 in tf))
results.append(('EC2+LB+RDS: lb_sg created',                  SG_LB in tf))
results.append(('EC2+LB+RDS: RDS subnet group provisioned',   'aws_db_subnet_group' in tf))
results.append(('EC2+LB+RDS: RDS instance created',           'aws_db_instance" "database"' in tf))
results.append(('EC2+LB+RDS: AMI data source present',        'data "aws_ami"' in tf))

# ---- Test 4: Custom SG — no auto ec2_sg ----
arch = make_arch([
    {'id': '1', 'name': 'web', 'type': 'compute', 'provider_type': 'aws_instance',
     'position': pos(), 'properties': {'instance_type': 't3.micro'}},
    {'id': '2', 'name': 'my_sg', 'type': 'security', 'provider_type': 'aws_security_group',
     'position': pos(200, 0), 'properties': {}},
])
tf = generate(arch).files.main_tf
results.append(('Custom SG: ec2_sg NOT auto-created',         SG_EC2 not in tf))
results.append(('Custom SG: user SG block present',           'aws_security_group" "my_sg"' in tf))

# ---- Test 5: outputs.tf ----
arch = make_arch([
    {'id': '1', 'name': 'app_server', 'type': 'compute', 'provider_type': 'aws_instance',
     'position': pos(), 'properties': {'docker_image': 'myapp:v1'}},
    {'id': '2', 'name': 'alb', 'type': 'load_balancer', 'provider_type': 'aws_lb',
     'position': pos(200, 0), 'properties': {}},
    {'id': '3', 'name': 'db', 'type': 'database', 'provider_type': 'aws_db_instance',
     'position': pos(0, 200), 'properties': {'engine': 'postgres', 'instance_class': 'db.t3.micro',
                                              'username': 'admin', 'password': 's3cr3t'}},
])
result = generate(arch)
out = result.files.outputs_tf
results.append(('Outputs: application_url present',            'application_url' in out))
results.append(('Outputs: EC2 public_ip present',              'public_ip' in out))
results.append(('Outputs: LB dns present',                     'dns_name' in out))
results.append(('Outputs: RDS endpoint present',               'endpoint' in out))

# ---- Test 6: variables.tf ----
var = result.files.variables_tf
results.append(('Vars: aws_region variable defined',           'variable "aws_region"' in var))
results.append(('Vars: db_password variable defined',          'variable "db_password"' in var))

# ---- Test 7: versions.tf ----
ver = result.files.versions_tf
results.append(('Versions: terraform block present',           'required_version' in ver))
results.append(('Versions: aws provider ~> 5.0',               '~> 5.0' in ver))

# ---- Test 8: EC2 with application metadata propagation ----
arch = make_arch(
    resources=[
        {'id': '1', 'name': 'server', 'type': 'compute', 'provider_type': 'aws_instance',
         'position': pos(), 'properties': {'instance_type': 't3.micro'}},
    ],
    application={'name': 'MyApp', 'container_image': 'myrepo/myapp:latest', 'app_port': 8080,
                 'git_repo': None}
)
tf = generate(arch).files.main_tf
results.append(('AppMeta: container_image propagated to EC2',  'myrepo/myapp:latest' in tf))

# ---- Test 9: Destroy API endpoint exists ----
try:
    from app.api.deployments import destroy_deployment
    results.append(('API: destroy_deployment endpoint importable', True))
except ImportError as e:
    results.append(('API: destroy_deployment endpoint importable', False))

# ---- Print results ----
print('=' * 60)
print('      FULL PIPELINE TEST RESULTS')
print('=' * 60)
passed = 0
failed = 0
for name, ok in results:
    status = 'PASS' if ok else 'FAIL'
    marker = '  ' if ok else '!!'
    print(f'{marker} {status}  {name}')
    if ok:
        passed += 1
    else:
        failed += 1

print()
print(f'Results: {passed}/{passed + failed} passed' + (' — ALL PASSED!' if failed == 0 else f' — {failed} FAILED!'))
sys.exit(0 if failed == 0 else 1)
