# SPDX-License-Identifier: AGPL-3.0-or-later
"""Invented course life for the demo: classes, hand-ins, grades, posts and an earlier semester."""

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    Announcement,
    Assignment,
    AssignmentAttachment,
    AssignmentSubmission,
    CalendarEvent,
    Course,
    CourseGradeItem,
    CourseSection,
    Exam,
    Grade,
    Resource,
    Semester,
)

SOURCE = "demo"
TIMETABLE = "demo-timetable"
# (course key, days ahead, hour in UTC, room)
CLASSES = (("programmieren", 0, 13, "Raum 2.014"), ("mathematik", 1, 8, "Hörsaal A"),
           ("grundlagen", 2, 11, "Raum 1.102"), ("englisch", 3, 14, "Raum 0.007"))
EARLIER_COURSES = (("studienstart", "Einführung ins Studium", "1,7"), ("technik", "Technische Informatik", "2,3"))


class DemoCourseRepository:
    def __init__(self, session: Session):
        self.session = session

    def _once(self, model, **keys):
        """The row with these keys, and whether it still has to be filled."""
        row = self.session.scalar(select(model).filter_by(**keys))
        if row is not None:
            return row, False
        return model(**keys), True

    def _add(self, row, **values) -> None:
        for name, value in values.items():
            setattr(row, name, value)
        self.session.add(row)
        self.session.flush()

    def earlier_semester(self, now: datetime) -> None:
        semester, new = self._once(Semester, name="Demo-Semester 0")
        if new:
            self._add(semester, is_current=False, starts_at=now - timedelta(days=240),
                      ends_at=now - timedelta(days=60))
        for key, name, value in EARLIER_COURSES:
            course, new = self._once(Course, source=SOURCE, source_id=key)
            if new:
                self._add(course, name=name, short_name=name, semester_id=semester.id)
            exam, new = self._once(Exam, source_key=f"demo-{key}-exam")
            if new:
                self._add(exam, course_id=course.id, title=f"Prüfung {name}", exam_at=now - timedelta(days=90))
                self.session.add(Grade(exam_id=exam.id, value=value, checked_at=now - timedelta(days=70)))

    def classes(self, course_ids: dict[str, int], names: dict[str, str], now: datetime) -> None:
        for key, days, hour, room in CLASSES:
            starts = (now + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0)
            if starts <= now:
                starts += timedelta(days=7)
            event, new = self._once(CalendarEvent, source=TIMETABLE, source_key=key)
            if new:
                self._add(event, course_id=course_ids[key], title=f"{names[key]} · {room}", starts_at=starts,
                          ends_at=starts + timedelta(minutes=90))

    def programming(self, course_id: int, now: datetime) -> None:
        """One course with every kind of state a course page can show."""
        week, new = self._once(CourseSection, course_id=course_id, source_id="week-2")
        if new:
            self._add(week, name="Woche 2 · Funktionen", position=2)
        link, new = self._once(Resource, source=SOURCE, source_key="programmieren-docs")
        if new:
            self._add(link, course_id=course_id, section_id=week.id, kind="link", name="Python-Dokumentation",
                      url="https://docs.python.org/3/", group_category="general")
        current = self.session.scalar(select(Assignment).where(
            Assignment.source == SOURCE, Assignment.source_key == "exercise-04"))
        if current is not None and not current.description:
            current.description = ("Schreibe eine Funktion, die den größten Wert einer Liste findet. "
                                   "Gib zusätzlich drei eigene Testfälle ab.")
        sheet = self.session.scalar(select(Resource).where(
            Resource.source == SOURCE, Resource.source_key == "programmieren-3"))
        if current is not None and sheet is not None:
            attachment, new = self._once(AssignmentAttachment, resource_id=sheet.id)
            if new:
                self._add(attachment, assignment_id=current.id)
        tasks = (
            ("exercise-01", "Demo-Übungsblatt 01", -21, "graded", "9 / 10",
             "Sauber gelöst. Achte beim nächsten Mal auf sprechende Namen."),
            ("exercise-02", "Demo-Übungsblatt 02", -12, "submitted", None, None),
            ("exercise-03", "Demo-Übungsblatt 03", -2, "draft", None, None),
        )
        for position, (key, title, days, status, grade, feedback) in enumerate(tasks, 1):
            task, new = self._once(Assignment, source=SOURCE, source_key=key)
            if new:
                self._add(task, course_id=course_id, title=title, due_at=now + timedelta(days=days),
                          delivery="online", description="Bearbeite die Aufgaben aus der Vorlesung.")
            state, new = self._once(AssignmentSubmission, assignment_id=task.id)
            if new:
                self._add(state, status=status, grade=grade, feedback=feedback, checked_at=now,
                          submitted_at=now + timedelta(days=days - 1) if status != "draft" else None)
            line, new = self._once(CourseGradeItem, source=SOURCE, source_key=f"programmieren:{key}")
            if new:
                self._add(line, course_id=course_id, assignment_id=task.id, item_type="mod", module="assign",
                          name=title, grade="9,00" if grade else None, grade_range="0–10",
                          percentage="90 %" if grade else None, feedback=feedback, position=position,
                          graded_at=now - timedelta(days=15) if grade else None, checked_at=now)
        total, new = self._once(CourseGradeItem, source=SOURCE, source_key="programmieren:total")
        if new:
            self._add(total, course_id=course_id, item_type="course", name="", grade="90,00",
                      grade_range="0–100", percentage="90 %", position=9, checked_at=now)
        posts = (
            ("welcome", "Willkommen im Kurs", 20, "Ankündigungen", 0,
             ("Schön, dass ihr da seid. Die Unterlagen erscheinen jeweils am Montag. "
              "Fragen stellt ihr am besten im Fragenforum.")),
            ("room", "Nächste Übung im Rechnerraum", 2, "Ankündigungen", 0,
             ("Bringt bitte euren eigenen Rechner mit installiertem Python mit. Wir arbeiten an Funktionen "
              "und Tests. Wer mag, bereitet das Beispiel von Seite 2 vor.")),
            ("loop", "Frage zur while-Schleife", 1, "Fragenforum", 3,
             "Wann ist eine while-Schleife sinnvoller als eine for-Schleife?"),
        )
        for key, title, age, forum, replies, body in posts:
            post, new = self._once(Announcement, source=SOURCE, source_key=f"programmieren:{key}")
            if new:
                self._add(post, course_id=course_id, title=title, body=body, forum_name=forum,
                          author="Prof. Beispiel", replies=replies, created_at=now - timedelta(days=age))
