"""Local-only stress cohort. Refuses any non-SQLite database.

Creates 50 accounts that connect only to each other. Emails are on
example.com, which does not receive mail, and nothing is emailed.
"""

import calendar
import random
import re
from datetime import date, timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q

from accounts.models import Account, Connection, Event, Person, Tag

COHORT_RE = re.compile(r"^stress-cohort-\d{2}@example\.com$")
PASSWORD = "StressCohort-2026!"
COUNT = 50
SEED = 20261217
TAG_COLORS = [
    "#a03f3c",
    "#9d4616",
    "#855b00",
    "#27762f",
    "#007974",
    "#1666aa",
    "#5d55a9",
]
TAG_NAMES = [
    "Family",
    "Close friends",
    "Work",
    "College",
    "Neighbors",
    "Travel",
    "Sports",
    "Music",
    "Book club",
    "Gaming",
    "Mentors",
    "Clients",
    "Running",
    "Food",
    "Holidays",
    "Kids",
    "Parents",
    "Team",
    "Volunteer",
    "Local",
]
FIRST_NAMES = [
    "Avery", "Blair", "Cameron", "Devon", "Ellis", "Finley", "Gray", "Harper",
    "Indigo", "Jordan", "Kai", "Logan", "Morgan", "Noel", "Oakley", "Parker",
    "Quinn", "Reese", "Sawyer", "Taylor", "Uma", "Vesper", "Winter", "Yael",
    "Zuri", "Ada", "Beau", "Cleo", "Drew", "Emery", "Frankie", "Glen",
    "Haven", "Ira", "Jules", "Kit", "Lane", "Marlow", "Nico", "Onyx",
    "Pilar", "Remy", "Shiloh", "Tatum", "Uri", "Val", "Wynn", "Xen",
    "Yves", "Zev",
]
LAST_NAMES = [
    "Adler", "Bloom", "Cho", "Dalton", "Ellison", "Faro", "Garcia", "Holm",
    "Ibarra", "Jensen", "Kline", "Lang", "Moreau", "Nash", "Okada", "Pike",
    "Quill", "Rossi", "Shah", "Tran", "Ueda", "Voss", "Walsh", "Xu",
    "Young", "Abebe", "Berg", "Costa", "Duval", "Engel", "Frost", "Ghosh",
    "Haddad", "Ivers", "Jamal", "Kaur", "Larsen", "Mendez", "Novak", "Osei",
    "Patel", "Rahman", "Silva", "Torres", "Usman", "Vega", "Weber", "Yilmaz",
    "Zhou", "Baptiste",
]
EVENT_TITLES = [
    "Coffee",
    "Dinner",
    "Weekend trip",
    "Project sync",
    "Hike",
    "Museum afternoon",
    "Concert",
    "Road trip",
    "Workshop",
    "Brunch",
    "Game night",
    "Beach days",
    "Conference",
    "Family visit",
    "Study group",
]


def _birthday(rng):
    year = rng.randint(1955, 2004)
    month = rng.randint(1, 12)
    day = rng.randint(1, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _cohort_users():
    User = get_user_model()
    return [
        user
        for user in User.objects.filter(
            email__startswith="stress-cohort-", email__endswith="@example.com"
        )
        if COHORT_RE.match(user.email or "")
    ]


class Command(BaseCommand):
    help = "Create or delete 50 local stress-test accounts. Never touches a remote database."

    def add_arguments(self, parser):
        parser.add_argument(
            "--delete",
            action="store_true",
            help="Delete only the stress-cohort-*@example.com accounts.",
        )

    def handle(self, *args, **options):
        engine = settings.DATABASES["default"]["ENGINE"]
        if engine != "django.db.backends.sqlite3":
            raise CommandError(
                f"Refusing to run: database engine is {engine}, not local SQLite."
            )

        if options["delete"]:
            self._delete()
            return

        existing = _cohort_users()
        if existing:
            raise CommandError(
                f"{len(existing)} stress accounts already exist. "
                "Run with --delete before creating them again."
            )

        rng = random.Random(SEED)
        today = date.today()
        horizon = today + timedelta(days=365)
        with transaction.atomic():
            people = self._create_accounts(rng)
            tags_by_owner = self._create_tags(rng, people)
            connections = self._create_connections(rng, people, tags_by_owner)
            event_count = self._create_events(
                rng, people, tags_by_owner, connections, today, horizon
            )
            self._check(people, today, horizon)

        degrees = [len(connections[person.id]) for person in people]
        tag_counts = [len(tags_by_owner[person.id]) for person in people]
        self.stdout.write(self.style.SUCCESS(
            f"Created {COUNT} accounts, {sum(degrees)} connection rows, "
            f"{sum(tag_counts)} tags, {event_count} events."
        ))
        self.stdout.write(
            f"Connections per account: {min(degrees)}–{max(degrees)}. "
            f"Tags per account: {min(tag_counts)}–{max(tag_counts)}."
        )
        self.stdout.write(
            f"Sign in as stress-cohort-01@example.com through "
            f"stress-cohort-{COUNT:02d}@example.com / {PASSWORD}"
        )

    def _create_accounts(self, rng):
        User = get_user_model()
        firsts = FIRST_NAMES[:]
        lasts = LAST_NAMES[:]
        rng.shuffle(firsts)
        rng.shuffle(lasts)
        people = []
        for index in range(COUNT):
            email = f"stress-cohort-{index + 1:02d}@example.com"
            first = firsts[index]
            last = lasts[index]
            user = User.objects.create_user(
                username=email,
                email=email,
                password=PASSWORD,
                first_name=first,
                last_name=last,
            )
            person = Person.objects.create(
                first_name=first,
                last_name=last,
                email=email,
                contact_email=email,
                birthday=_birthday(rng),
            )
            Account.objects.create(user=user, person=person, timezone="America/New_York")
            people.append(person)
        return people

    def _create_tags(self, rng, people):
        tags_by_owner = {}
        for person in people:
            count = rng.randint(0, 15)
            names = rng.sample(TAG_NAMES, count)
            tags = [
                Tag.objects.create(
                    owner=person,
                    name=name,
                    color=TAG_COLORS[offset % len(TAG_COLORS)],
                )
                for offset, name in enumerate(names)
            ]
            tags_by_owner[person.id] = tags
        return tags_by_owner

    def _create_connections(self, rng, people, tags_by_owner):
        """Undirected links inside the cohort, stored once in each direction."""
        edges = set()
        last = len(people) - 1
        for index, _person in enumerate(people):
            others = [other for other in range(len(people)) if other != index]
            for target in rng.sample(others, rng.randint(0, min(12, last))):
                edges.add((min(index, target), max(index, target)))

        connections = {person.id: [] for person in people}
        for left, right in edges:
            for owner, target in ((people[left], people[right]), (people[right], people[left])):
                connection = Connection.objects.create(
                    owner=owner,
                    target=target,
                    status=Connection.ACCEPTED,
                )
                owned_tags = tags_by_owner[owner.id]
                if owned_tags:
                    picked = rng.sample(owned_tags, rng.randint(0, len(owned_tags)))
                    connection.tags.set(picked)
                connections[owner.id].append(connection)
        return connections

    def _create_events(self, rng, people, tags_by_owner, connections, today, horizon):
        User = get_user_model()
        types = [choice for choice, _label in Event.EVENT_TYPE_CHOICES if choice != Event.BIRTHDAY]
        created = 0
        for person in people:
            user = User.objects.get(account__person=person)
            contacts = [connection.target for connection in connections[person.id]]
            owned_tags = tags_by_owner[person.id]
            for _ in range(rng.randint(0, 15)):
                length = rng.randint(1, 20)
                latest = horizon - timedelta(days=length - 1)
                start = today + timedelta(days=rng.randint(0, (latest - today).days))
                end = None if length == 1 else start + timedelta(days=length - 1)
                event = Event.objects.create(
                    user=user,
                    start_date=start,
                    end_date=end,
                    type=rng.choice(types),
                    title=rng.choice(EVENT_TITLES),
                )
                if contacts:
                    event.people.set(rng.sample(contacts, rng.randint(0, min(4, len(contacts)))))
                if owned_tags:
                    event.tags.set(rng.sample(owned_tags, rng.randint(0, min(3, len(owned_tags)))))
                created += 1
        return created

    def _check(self, people, today, horizon):
        ids = [person.id for person in people]
        users = [person.account.user for person in people]
        if len(users) != COUNT:
            raise CommandError(f"Expected {COUNT} accounts, found {len(users)}.")

        outside = Connection.objects.filter(owner_id__in=ids).exclude(target_id__in=ids)
        if outside.exists():
            raise CommandError("A connection points outside the cohort.")

        leaked_people = Event.people.through.objects.filter(event__user__in=users).exclude(
            person_id__in=ids
        )
        if leaked_people.exists():
            raise CommandError("An event includes someone outside the cohort.")

        bad_dates = Event.objects.filter(user__in=users).filter(
            Q(start_date__lt=today) | Q(start_date__gt=horizon) | Q(end_date__gt=horizon)
        )
        if bad_dates.exists():
            raise CommandError("An event falls outside today through one year ahead.")

        for event in Event.objects.filter(user__in=users).only("start_date", "end_date"):
            length = 1 if event.end_date is None else (event.end_date - event.start_date).days + 1
            if not 1 <= length <= 20:
                raise CommandError(f"Event length {length} is outside 1–20 days.")

        for person in people:
            count = Tag.objects.filter(owner=person).count()
            if count > 15:
                raise CommandError(f"{person} has {count} tags.")

    def _delete(self):
        users = _cohort_users()
        person_ids = list(
            Account.objects.filter(user__in=users).values_list("person_id", flat=True)
        )
        User = get_user_model()
        with transaction.atomic():
            User.objects.filter(id__in=[user.id for user in users]).delete()
            Person.objects.filter(id__in=person_ids).delete()
        self.stdout.write(self.style.SUCCESS(f"Deleted {len(users)} stress accounts."))
