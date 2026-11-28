# SPDX-License-Identifier: AGPL-3.0-or-later
"""Give personal tasks subtasks, a manual order and labels."""
import sqlalchemy as sa

from alembic import op

revision = 'ffc4e7a2b9d6'  # pragma: allowlist secret -- public schema ID
down_revision = 'ffa1b7c3d9e4'  # pragma: allowlist secret -- public schema ID
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('tasks') as batch:
        batch.add_column(sa.Column('parent_id', sa.String(36), nullable=True))
        batch.add_column(sa.Column('position', sa.Integer(), nullable=False, server_default='0'))
        batch.add_column(sa.Column('labels', sa.JSON(), nullable=False, server_default='[]'))
        batch.create_foreign_key('fk_tasks_parent_id', 'tasks', ['parent_id'], ['id'])
        batch.create_index('ix_tasks_parent_id', ['parent_id'])
    # Existing tasks keep the order in which they were written down.
    op.execute(
        'UPDATE tasks SET position = (SELECT count(*) FROM tasks AS earlier '
        'WHERE earlier.created_at < tasks.created_at '
        'OR (earlier.created_at = tasks.created_at AND earlier.id <= tasks.id))'
    )


def downgrade():
    with op.batch_alter_table('tasks') as batch:
        batch.drop_index('ix_tasks_parent_id')
        batch.drop_constraint('fk_tasks_parent_id', type_='foreignkey')
        batch.drop_column('labels')
        batch.drop_column('position')
        batch.drop_column('parent_id')
