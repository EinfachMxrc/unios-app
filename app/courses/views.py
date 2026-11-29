# SPDX-License-Identifier: AGPL-3.0-or-later
"""Responses of the course list and the course page."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.web.schemas import CourseView, SemesterView

TaskState = Literal["done", "open", "overdue", "past", "removed"]


class CourseEventView(BaseModel):
    title: str
    starts_at: datetime
    ends_at: datetime | None
    url: str | None


class CourseExamView(BaseModel):
    title: str
    exam_at: datetime


class CourseProgressView(BaseModel):
    """Tasks still on Moodle; "past" are due ones whose hand-in is unknown."""

    total: int
    done: int
    open: int
    overdue: int
    past: int


class CourseCardView(CourseView):
    next_event: CourseEventView | None
    next_exam: CourseExamView | None
    progress: CourseProgressView


class CourseListView(BaseModel):
    courses: list[CourseCardView]
    semesters: list[SemesterView]


class TaskSubmissionView(BaseModel):
    status: Literal["none", "draft", "submitted", "graded", "unclear"]
    submitted_at: datetime | None
    extension_at: datetime | None
    checked_at: datetime


class TaskAttachmentView(BaseModel):
    resource_id: int
    name: str
    version_id: int | None
    size: int | None
    mime_type: str | None
    removed_upstream: bool


class CourseTaskView(BaseModel):
    id: int
    title: str
    url: str | None
    due_at: datetime | None
    description: str
    delivery: str
    removed_upstream: bool
    state: TaskState
    personal_status: str | None
    submission: TaskSubmissionView | None
    grade: str | None
    feedback: str | None
    attachments: list[TaskAttachmentView]


class CourseGradeView(BaseModel):
    id: int
    name: str
    item_type: str
    assignment_id: int | None
    grade: str | None
    grade_range: str | None
    percentage: str | None
    weight: str | None
    feedback: str | None
    graded_at: datetime | None


class CourseExamGradeView(BaseModel):
    title: str
    value: str
    checked_at: datetime


class CoursePostView(BaseModel):
    id: int
    title: str
    body: str
    url: str | None
    created_at: datetime | None
    forum_name: str | None
    author: str | None
    replies: int | None


class CourseSummaryView(BaseModel):
    course_id: int
    moodle_url: str | None
    moodle_grades_url: str | None
    next_event: CourseEventView | None
    next_exam: CourseExamView | None
    progress: CourseProgressView
    assignments: list[CourseTaskView]
    course_grade: CourseGradeView | None
    grade_items: list[CourseGradeView]
    exam_grades: list[CourseExamGradeView]
    grades_checked_at: datetime | None
    posts: list[CoursePostView]
