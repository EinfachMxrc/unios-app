# SPDX-License-Identifier: AGPL-3.0-or-later
"""Remember the pins on study entries of every kind."""
import sqlalchemy as sa

from alembic import op

revision = 'ffa2c8d5e1f6'  # pragma: allowlist secret -- public schema ID
down_revision = 'ffa1b7c3d9e4'  # pragma: allowlist secret -- public schema ID
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('pins', sa.Column('id', sa.Integer(), primary_key=True),
                    sa.Column('object_type', sa.String(30), nullable=False),
                    sa.Column('object_id', sa.String(80), nullable=False),
                    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
                    sa.UniqueConstraint('object_type', 'object_id'))


def downgrade():
    op.drop_table('pins')
