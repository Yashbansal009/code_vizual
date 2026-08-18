"""Phase 3 — Add deployment, terraform generation, approval, and audit log tables

Revision ID: 0002_phase3_deployments
Revises: 0001_initial
Create Date: 2025-01-15 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0002_phase3_deployments'
down_revision = '0001_initial'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Create terraform_generations table
    op.create_table(
        'terraform_generations',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('architecture_id', sa.Integer(), nullable=False),
        sa.Column('terraform_files', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('fmt_valid', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('validate_valid', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('checkov_passed', sa.Boolean(), nullable=True),
        sa.Column('checkov_findings', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['architecture_id'], ['architectures.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_terraform_generations_id'), 'terraform_generations', ['id'], unique=False)
    op.create_index(op.f('ix_terraform_generations_architecture_id'), 'terraform_generations', ['architecture_id'], unique=False)

    # Create deployments table
    op.create_table(
        'deployments',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('architecture_id', sa.Integer(), nullable=False),
        sa.Column('mode', sa.Enum('generate_only', 'deploy', name='deploymentmode'), nullable=False, server_default='deploy'),
        sa.Column('status', sa.Enum('queued', 'running', 'security_scan', 'plan_ready', 'awaiting_approval', 'applying', 'completed', 'failed', 'cancelled', name='deploymentstatus'), nullable=False, server_default='queued'),
        sa.Column('application_name', sa.String(length=255), nullable=True),
        sa.Column('container_image', sa.String(length=500), nullable=True),
        sa.Column('terraform_generation_id', sa.Integer(), nullable=True),
        sa.Column('approval_status', sa.Enum('pending', 'approved', 'rejected', name='approvalstatus'), nullable=False, server_default='pending'),
        sa.Column('plan_summary', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('apply_status', sa.String(length=50), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('terraform_outputs', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['architecture_id'], ['architectures.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['terraform_generation_id'], ['terraform_generations.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_deployments_id'), 'deployments', ['id'], unique=False)
    op.create_index(op.f('ix_deployments_architecture_id'), 'deployments', ['architecture_id'], unique=False)

    # Create deployment_approvals table
    op.create_table(
        'deployment_approvals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('deployment_id', sa.Integer(), nullable=False),
        sa.Column('status', sa.Enum('pending', 'approved', 'rejected', name='approvalstatus'), nullable=False),
        sa.Column('reason', sa.Text(), nullable=True),
        sa.Column('security_override', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('override_reason', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['deployment_id'], ['deployments.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_deployment_approvals_id'), 'deployment_approvals', ['id'], unique=False)
    op.create_index(op.f('ix_deployment_approvals_deployment_id'), 'deployment_approvals', ['deployment_id'], unique=False)

    # Create deployment_audit_logs table
    op.create_table(
        'deployment_audit_logs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('deployment_id', sa.Integer(), nullable=False),
        sa.Column('event_type', sa.String(length=50), nullable=False),
        sa.Column('event_details', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['deployment_id'], ['deployments.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_deployment_audit_logs_id'), 'deployment_audit_logs', ['id'], unique=False)
    op.create_index(op.f('ix_deployment_audit_logs_deployment_id'), 'deployment_audit_logs', ['deployment_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_deployment_audit_logs_deployment_id'), table_name='deployment_audit_logs')
    op.drop_index(op.f('ix_deployment_audit_logs_id'), table_name='deployment_audit_logs')
    op.drop_table('deployment_audit_logs')
    
    op.drop_index(op.f('ix_deployment_approvals_deployment_id'), table_name='deployment_approvals')
    op.drop_index(op.f('ix_deployment_approvals_id'), table_name='deployment_approvals')
    op.drop_table('deployment_approvals')
    
    op.drop_index(op.f('ix_deployments_architecture_id'), table_name='deployments')
    op.drop_index(op.f('ix_deployments_id'), table_name='deployments')
    op.drop_table('deployments')
    
    op.drop_index(op.f('ix_terraform_generations_architecture_id'), table_name='terraform_generations')
    op.drop_index(op.f('ix_terraform_generations_id'), table_name='terraform_generations')
    op.drop_table('terraform_generations')
