# SPDX-License-Identifier: AGPL-3.0-or-later
"""Mirror hand-in states, gradebooks, task attachments and forum details per course."""
import sqlalchemy as sa

from alembic import op

revision = 'ffb2c8d4e1f5'  # pragma: allowlist secret -- public schema ID
down_revision = 'ffa1b7c3d9e4'  # pragma: allowlist secret -- public schema ID
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('assignment_submissions', sa.Column('id', sa.Integer(), primary_key=True),
                    sa.Column('assignment_id', sa.Integer(), sa.ForeignKey('assignments.id'),
                              nullable=False, unique=True),
                    sa.Column('status', sa.String(20), nullable=False),
                    sa.Column('grade', sa.String(200), nullable=True),
                    sa.Column('feedback', sa.Text(), nullable=True),
                    sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=True),
                    sa.Column('extension_at', sa.DateTime(timezone=True), nullable=True),
                    sa.Column('checked_at', sa.DateTime(timezone=True), nullable=False))
    op.create_table('assignment_attachments', sa.Column('id', sa.Integer(), primary_key=True),
                    sa.Column('assignment_id', sa.Integer(), sa.ForeignKey('assignments.id'), nullable=False),
                    sa.Column('resource_id', sa.Integer(), sa.ForeignKey('resources.id'),
                              nullable=False, unique=True))
    op.create_index('ix_assignment_attachments_assignment_id', 'assignment_attachments', ['assignment_id'])
    op.create_table('course_grade_items', sa.Column('id', sa.Integer(), primary_key=True),
                    sa.Column('source', sa.String(40), nullable=False),
                    sa.Column('source_key', sa.String(200), nullable=False),
                    sa.Column('course_id', sa.Integer(), sa.ForeignKey('courses.id'), nullable=False),
                    sa.Column('assignment_id', sa.Integer(), sa.ForeignKey('assignments.id'), nullable=True),
                    sa.Column('item_type', sa.String(20), nullable=False),
                    sa.Column('module', sa.String(40), nullable=True),
                    sa.Column('name', sa.String(500), nullable=False),
                    sa.Column('grade', sa.String(200), nullable=True),
                    sa.Column('grade_range', sa.String(100), nullable=True),
                    sa.Column('percentage', sa.String(50), nullable=True),
                    sa.Column('weight', sa.String(50), nullable=True),
                    sa.Column('feedback', sa.Text(), nullable=True),
                    sa.Column('graded_at', sa.DateTime(timezone=True), nullable=True),
                    sa.Column('position', sa.Integer(), nullable=False),
                    sa.Column('checked_at', sa.DateTime(timezone=True), nullable=False),
                    sa.Column('removed_upstream', sa.Boolean(), nullable=False),
                    sa.UniqueConstraint('source', 'source_key'))
    op.create_index('ix_course_grade_items_course_id', 'course_grade_items', ['course_id'])
    op.add_column('announcements', sa.Column('forum_name', sa.String(300), nullable=True))
    op.add_column('announcements', sa.Column('author', sa.String(200), nullable=True))
    op.add_column('announcements', sa.Column('replies', sa.Integer(), nullable=True))


def downgrade():
    with op.batch_alter_table('announcements') as batch:
        batch.drop_column('replies')
        batch.drop_column('author')
        batch.drop_column('forum_name')
    op.drop_table('course_grade_items')
    op.drop_table('assignment_attachments')
    op.drop_table('assignment_submissions')
