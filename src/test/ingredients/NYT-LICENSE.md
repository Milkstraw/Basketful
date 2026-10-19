# nyt-sample.json: source and licence

`nyt-sample.json` holds 2,000 lines taken from `nyt-ingredients-snapshot-2015.csv`
in the New York Times' [ingredient-phrase-tagger](https://github.com/nytimes/ingredient-phrase-tagger),
at commit `e414c2ca279f23c99c8338ceba00653d88d40dfe`. It is used only to test
Basketful's ingredient parser (#117).

**Changes made:** a fixed random sample (seed 117) of the snapshot's lines with
text, in the snapshot's order, converted from CSV to JSON. The `index` and
`range_end` columns are dropped, and each field is trimmed. Made by
`scripts/make-ingredient-corpus.mjs`.

The project's licence, as published in its `LICENSE.md`:

> Copyright (c) 2016 The New York Times Company
>
> Licensed under the Apache License, Version 2.0 (the "License");
> you may not use this library except in compliance with the License.
> You may obtain a copy of the License at
>
>   <http://www.apache.org/licenses/LICENSE-2.0>
>
> Unless required by applicable law or agreed to in writing, software
> distributed under the License is distributed on an "AS IS" BASIS,
> WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
> See the License for the specific language governing permissions and
> limitations under the License.

The full text of the Apache License 2.0 is in `APACHE-2.0.txt`, beside this file.
