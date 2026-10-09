VALID_ARCHITECTURE = {
    "version": "1.0",
    "provider": "aws",
    "region": "ap-south-1",
    "resources": [
        {
            "id": "vpc-1",
            "type": "network",
            "provider_type": "aws_vpc",
            "name": "main_vpc",
            "properties": {},
            "position": {"x": 100, "y": 100},
        },
        {
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "web_server",
            "properties": {"instance_type": "t3.medium"},
            "position": {"x": 400, "y": 200},
        },
    ],
    "connections": [
        {"from": "vpc-1", "to": "ec2-1", "id": "conn-1", "relationship": "contains"}
    ],
}


def _create_project(client, name="Test Project"):
    return client.post("/api/projects", json={"name": name}).json()


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_create_architecture(client):
    project = _create_project(client)
    response = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "My Arch", "architecture": VALID_ARCHITECTURE},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "My Arch"
    assert data["provider"] == "aws"
    assert data["region"] == "ap-south-1"
    assert data["project_id"] == project["id"]


def test_create_architecture_invalid_provider(client):
    project = _create_project(client)
    invalid = {**VALID_ARCHITECTURE, "provider": "azure"}
    response = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Bad Arch", "architecture": invalid},
    )
    assert response.status_code == 400


def test_create_architecture_invalid_region(client):
    project = _create_project(client)
    invalid = {**VALID_ARCHITECTURE, "region": "xx-invalid-1"}
    response = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Bad Arch", "architecture": invalid},
    )
    assert response.status_code == 400


def test_list_architectures_for_project(client):
    project = _create_project(client)
    client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Arch 1", "architecture": VALID_ARCHITECTURE},
    )
    client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Arch 2", "architecture": VALID_ARCHITECTURE},
    )
    response = client.get(f"/api/projects/{project['id']}/architectures")
    assert response.status_code == 200
    assert len(response.json()) == 2


def test_get_architecture(client):
    project = _create_project(client)
    created = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "My Arch", "architecture": VALID_ARCHITECTURE},
    ).json()
    response = client.get(f"/api/architectures/{created['id']}")
    assert response.status_code == 200
    assert response.json()["name"] == "My Arch"


def test_get_architecture_not_found(client):
    response = client.get("/api/architectures/999")
    assert response.status_code == 404


def test_update_architecture(client):
    project = _create_project(client)
    created = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Old Name", "architecture": VALID_ARCHITECTURE},
    ).json()
    response = client.put(
        f"/api/architectures/{created['id']}",
        json={"name": "New Name"},
    )
    assert response.status_code == 200
    assert response.json()["name"] == "New Name"


def test_delete_architecture(client):
    project = _create_project(client)
    created = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "To Delete", "architecture": VALID_ARCHITECTURE},
    ).json()
    response = client.delete(f"/api/architectures/{created['id']}")
    assert response.status_code == 204
    response = client.get(f"/api/architectures/{created['id']}")
    assert response.status_code == 404


def test_export_architecture(client):
    project = _create_project(client)
    created = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Export Me", "architecture": VALID_ARCHITECTURE},
    ).json()
    response = client.get(f"/api/architectures/{created['id']}/export")
    assert response.status_code == 200
    data = response.json()
    assert "architecture" in data
    assert data["architecture"]["provider"] == "aws"
    assert data["architecture"]["region"] == "ap-south-1"


def test_validate_architecture(client):
    project = _create_project(client)
    created = client.post(
        f"/api/projects/{project['id']}/architectures",
        json={"name": "Valid Arch", "architecture": VALID_ARCHITECTURE},
    ).json()
    response = client.post(f"/api/architectures/{created['id']}/validate")
    assert response.status_code == 200
    assert response.json()["valid"] is True


def test_validate_architecture_direct(client):
    response = client.post("/api/architectures/validate", json=VALID_ARCHITECTURE)
    assert response.status_code == 200
    assert response.json()["valid"] is True


def test_list_all_architectures(client):
    p1 = _create_project(client, "P1")
    p2 = _create_project(client, "P2")
    client.post(f"/api/projects/{p1['id']}/architectures",
                json={"name": "A1", "architecture": VALID_ARCHITECTURE})
    client.post(f"/api/projects/{p2['id']}/architectures",
                json={"name": "A2", "architecture": VALID_ARCHITECTURE})
    response = client.get("/api/architectures")
    assert response.status_code == 200
    assert len(response.json()) == 2


def test_provider_api(client):
    response = client.get("/api/providers")
    assert response.status_code == 200
    providers = response.json()
    assert any(p["name"] == "aws" for p in providers)


def test_provider_regions(client):
    response = client.get("/api/providers/aws/regions")
    assert response.status_code == 200
    data = response.json()
    assert "regions" in data
    assert "ap-south-1" in data["regions"]


def test_provider_resources(client):
    response = client.get("/api/providers/aws/resources")
    assert response.status_code == 200
    data = response.json()
    assert "resources" in data
    assert len(data["resources"]) > 0
