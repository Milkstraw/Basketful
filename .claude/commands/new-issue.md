---
description: Turn a request from chat into a well-formed GitHub issue.
argument-hint: <what the owner asked for, in their words>
---

Turn this into a GitHub issue in `Milkstraw/Grocery-List`: $ARGUMENTS

1. Search open and closed issues for a duplicate. If one exists, link it and
   stop.
2. Read enough of the code to write a grounded Context: the files and lines
   involved and what they do today. Do not start fixing anything.
3. Write the issue in the shape of the matching form in
   `.github/ISSUE_TEMPLATE/` (`bug.yml` or `feature.yml`):
   - **Bug:** what happened, steps to reproduce, expected vs actual, device /
     browser, Given/When/Then acceptance criteria, non-goals.
   - **Feature:** the problem, the proposed behaviour, Given/When/Then
     acceptance criteria, non-goals, open questions.
4. Size it (see `docs/specs/README.md`). If it needs a spec file, say so in
   the issue — the file is written on the branch as its first commit.
5. Label it `bug`, `feature`, or `chore`; add `needs-info` if an open
   question blocks building. Do **not** add `ready`.
6. Show the owner the issue link and the acceptance criteria, and ask for a
   go-ahead. Only when they give it, add `ready` (and remove `needs-info`).
   `ready` is what `/work-issue` and any automation look for.
