# SPDX-License-Identifier: AGPL-3.0-or-later
"""Keep the student's own hand-in status for each assignment."""

from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

revision = 'ffb2c8d4e0a1'  # pragma: allowlist secret -- public schema ID
down_revision = 'ffa1b7c3d9e4'  # pragma: allowlist secret -- public schema ID
branch_labels = None
depends_on = None

# The three earlier personal states of an assignment. They stay in object_metadata.
LEGACY = {'open': 'not_started', 'working': 'in_progress', 'done': 'submitted'}


def upgrade():
    progress = op.create_table(
        'assignment_progress',
        sa.Column('assignment_id', sa.Integer(), sa.ForeignKey('assignments.id'), primary_key=True),
        sa.Column('status', sa.String(12), nullable=False),
        sa.Column('evidence', sa.String(12), nullable=True),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False))
    connection = op.get_bind()
    known = {row[0] for row in connection.execute(sa.text('SELECT id FROM assignments'))}
    rows = connection.execute(sa.text(
        "SELECT object_id, workflow_status FROM object_metadata "
        "WHERE object_type = 'assignment' AND workflow_status IS NOT NULL")).all()
    now = datetime.now(UTC)
    carried = [{'assignment_id': int(object_id), 'status': LEGACY[status], 'evidence': None,
                'revision': 1, 'updated_at': now}
               for object_id, status in rows
               if status in LEGACY and str(object_id).isdigit() and int(object_id) in known]
    if carried:
        op.bulk_insert(progress, carried)


def downgrade():
    op.drop_table('assignment_progress')
