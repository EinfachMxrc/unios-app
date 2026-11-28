# SPDX-License-Identifier: AGPL-3.0-or-later
"""Number notes and quick notes, and remember which quick notes became part of a note."""
import sqlalchemy as sa

from alembic import op

revision = 'ffb4c8d2a6f1'  # pragma: allowlist secret -- public schema ID
down_revision = 'ffa1b7c3d9e4'  # pragma: allowlist secret -- public schema ID
branch_labels = None
depends_on = None

# Plain ADD COLUMN on purpose: rebuilding these tables would drop their triggers.
NUMBERED = (('notes', 'NOT'), ('jots', 'JOT'))


def upgrade():
    op.create_table('entry_counters', sa.Column('prefix', sa.String(8), primary_key=True),
                    sa.Column('last_number', sa.Integer(), nullable=False))
    for table, prefix in NUMBERED:
        op.add_column(table, sa.Column('number', sa.Integer(), nullable=True))
        # Oldest entry first, trashed ones included, so a restored entry already has its code.
        op.execute(f'UPDATE {table} SET number = ordered.position FROM '
                   f'(SELECT id, row_number() OVER (ORDER BY created_at, id) AS position FROM {table}) AS ordered '
                   f'WHERE {table}.id = ordered.id')
        op.create_index(f'ix_{table}_number', table, ['number'], unique=True)
        op.execute(f"INSERT INTO entry_counters(prefix, last_number) "
                   f"SELECT '{prefix}', coalesce(max(number), 0) FROM {table}")
    op.add_column('jots', sa.Column('incorporated_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('jots', sa.Column('incorporated_note_id', sa.String(36), nullable=True))
    op.create_index('ix_jots_incorporated_at', 'jots', ['incorporated_at'])


def downgrade():
    op.drop_index('ix_jots_incorporated_at', table_name='jots')
    op.drop_column('jots', 'incorporated_note_id')
    op.drop_column('jots', 'incorporated_at')
    for table, _ in NUMBERED:
        op.drop_index(f'ix_{table}_number', table_name=table)
        op.drop_column(table, 'number')
    op.drop_table('entry_counters')
