# SPDX-License-Identifier: AGPL-3.0-or-later
"""Give exams a study status and linked decks, and modules a course and weighted parts."""
import sqlalchemy as sa

from alembic import op

revision = 'a7c3e1f5b9d2'  # pragma: allowlist secret -- public schema ID
down_revision = 'ffa1b7c3d9e4'  # pragma: allowlist secret -- public schema ID
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('exams', sa.Column('status', sa.String(10), nullable=False, server_default='upcoming'))
    op.add_column('exams', sa.Column('location', sa.String(200), nullable=True))
    op.add_column('exams', sa.Column('revision', sa.Integer(), nullable=False, server_default='1'))
    op.add_column('exams', sa.Column('archived_at', sa.DateTime(timezone=True), nullable=True))
    op.create_index('ix_exams_archived_at', 'exams', ['archived_at'])
    op.create_table('exam_decks',
                    sa.Column('exam_id', sa.Integer(), sa.ForeignKey('exams.id'), primary_key=True),
                    sa.Column('deck_id', sa.BigInteger(), primary_key=True),
                    sa.Column('name', sa.String(300), nullable=False))
    # SQLite cannot add a foreign key to an existing table without rebuilding it.
    with op.batch_alter_table('academic_modules') as batch:
        batch.add_column(sa.Column('course_id', sa.Integer(), nullable=True))
        batch.create_foreign_key('fk_academic_modules_course_id', 'courses', ['course_id'], ['id'])
        batch.create_index('ix_academic_modules_course_id', ['course_id'])
    op.create_table('grade_components',
                    sa.Column('id', sa.Integer(), primary_key=True),
                    sa.Column('module_id', sa.Integer(), sa.ForeignKey('academic_modules.id'), nullable=False),
                    sa.Column('exam_id', sa.Integer(), sa.ForeignKey('exams.id'), nullable=True),
                    sa.Column('title', sa.String(300), nullable=False),
                    sa.Column('weight_hundredths', sa.Integer(), nullable=True),
                    sa.Column('grade_hundredths', sa.Integer(), nullable=True),
                    sa.Column('revision', sa.Integer(), nullable=False),
                    sa.Column('history', sa.JSON(), nullable=False),
                    sa.Column('archived_at', sa.DateTime(timezone=True), nullable=True),
                    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
                    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False))
    op.create_index('ix_grade_components_module_id', 'grade_components', ['module_id'])
    op.create_index('ix_grade_components_exam_id', 'grade_components', ['exam_id'])


def downgrade():
    op.drop_table('grade_components')
    with op.batch_alter_table('academic_modules') as batch:
        batch.drop_index('ix_academic_modules_course_id')
        batch.drop_constraint('fk_academic_modules_course_id', type_='foreignkey')
        batch.drop_column('course_id')
    op.drop_table('exam_decks')
    op.drop_index('ix_exams_archived_at', table_name='exams')
    with op.batch_alter_table('exams') as batch:
        for column in ('archived_at', 'revision', 'location', 'status'):
            batch.drop_column(column)
