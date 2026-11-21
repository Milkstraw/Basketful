# Migration number claims

Every migration is `NNNN_name.sql`, and two branches that pick the same number
collide only at `supabase db reset`, after both have tests written against it.
This table is the one place every number is spoken for. `npm test` checks it
(`src/lib/migrations/claims.test.ts`).

**To claim a number:** add a row with the next free number and status
`claimed`, in your branch's first commit (the spec file's commit), and write
the number in the spec's header table. Take the number after the highest row,
not after the highest file: claims that have no file yet count.

**When the migration lands:** in the commit that adds the file, change the row
to `merged`. The test fails if a file has no row, if two rows or two files
share a number, or if a row says `merged` with no file (or `claimed` with one).

A gap is fine: a claimed number whose work is cancelled stays as a row with
status `claimed` until somebody removes it in a docs commit. Never renumber a
migration that has been applied anywhere.

| Number | Issue | Name                             | Status  |
| ------ | ----- | -------------------------------- | ------- |
| 0001   | —     | foundations                      | merged  |
| 0002   | —     | recipes                          | merged  |
| 0003   | —     | plans                            | merged  |
| 0004   | —     | seed                             | merged  |
| 0005   | —     | household members                | merged  |
| 0006   | —     | save recipe version              | merged  |
| 0007   | —     | save recipe tags                 | merged  |
| 0008   | —     | import ingredients               | merged  |
| 0009   | —     | add recipe to week               | merged  |
| 0010   | —     | library                          | merged  |
| 0011   | —     | merge vegetarian                 | merged  |
| 0012   | —     | plan screen                      | merged  |
| 0013   | —     | move plan recipe                 | merged  |
| 0014   | —     | generate plan items              | merged  |
| 0015   | —     | shopping                         | merged  |
| 0016   | —     | finish plan                      | merged  |
| 0017   | —     | store settings                   | merged  |
| 0018   | —     | import household                 | merged  |
| 0019   | —     | curated recipes                  | merged  |
| 0020   | —     | curated seed                     | merged  |
| 0021   | —     | locked version cascades          | merged  |
| 0022   | —     | plan rearrange                   | merged  |
| 0023   | —     | account approvals                | merged  |
| 0024   | —     | admin foundation                 | merged  |
| 0025   | —     | admin households recipes         | merged  |
| 0026   | —     | admin list members               | merged  |
| 0027   | —     | admin system state               | merged  |
| 0029   | #61   | week start dow                   | merged  |
| 0030   | #72   | one week start for the household | claimed |
| 0031   | #69   | last seen version                | merged  |
| 0032   | #87   | schema info                      | merged  |
| 0033   | #79   | quick add item                   | merged  |
| 0034   | #83   | merge size variant catalog       | merged  |
| 0035   | #76   | liquid fl oz                     | merged  |
| 0036   | #70   | profiles                         | merged  |
| 0037   | #71   | list notifications               | merged  |
| 0038   | #73   | quick add categorize             | merged  |
| 0039   | #130  | list milestone notifications     | merged  |
| 0040   | #133  | finish and cooked                | merged  |
| 0041   | #146  | plan tiers                       | claimed |

Notes:

- `0028` has a seed test (`supabase/tests/0028_demo_household.test.sql`) and no
  migration. #70 claimed it, then moved to `0036` when its build started.
- #71 (list push notifications) first claimed `0029`, which #61 took; it moved
  to `0037` when its build started.
- The recorder `record_schema_version` exists from `0032` (#87), so a migration
  numbered below that fails on a fresh reset. `0030` (#72) is unbuilt: when its
  build starts, move its row to the next free number.
