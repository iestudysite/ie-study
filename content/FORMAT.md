# Content format

## course.json
```json
{
  "id": "ie251", "code": "IE 251", "title": "Manufacturing Materials",
  "groups": [{"id": "m1", "name": "Mid 1"}, {"id": "m2", "name": "Mid 2"}, {"id": "fin", "name": "Final"},
             {"id": "extra", "name": "Not in the slides", "note": "..."}],
  "lectures": [{"id": "l1", "group": "m1", "short": "Lec 1 · Introduction", "title": "...", "count": 24}]
}
```

## <lecture>.json
```json
{
  "id": "l9", "group": "fin", "short": "Lec 9 · Heat Treatment", "title": "Lecture 9: Heat Treatment",
  "subtitle": "...", "topics": ["Case hardening", "..."], "notes_ar_html": "<h3>...</h3>",
  "questions": [ ... ]
}
```

### Question
| field | type | notes |
|---|---|---|
| id | string | `<lecture>-<section>-<n>`, never reused (progress is keyed by it) |
| type | `tf` \| `mcq` \| `essay` \| `problem` | |
| question | HTML string | |
| options | string[] | tf/mcq only. T/F is `["True","False"]` |
| answer | number | tf/mcq: index of the correct option |
| explain_en / explain_ar | string | tf/mcq explanation |
| answer_html | HTML string | essay/problem model answer |
| figure_html | HTML string | optional; images as `<img src="img/<file>">` |
| sources | string[] | exams it came in, e.g. `["Final 2020", "2018-M1"]` |
| final | bool | came in a final exam |
| flag | bool | doubtful answer, explained in the lecture notes |
| basis | string | where the answer comes from: Slides, Textbook, Key, Graded |
| topic | string | one of the lecture's `topics` (for weak points) |

"Repeated" = 2 or more `sources` that are real exams (ignore `Slides`, `Slide problem`).
