# Company search

**[Open the live page](https://saket207.github.io/company-search/)**

Find a company by its name, old name or company number, even when the spelling is off. Built for FileSure's take-home project over their list of 600 made-up companies.

| You type | You get |
| --- | --- |
| `blue peek infra` | Bluepeak Infra companies, with a note saying how the spelling was read |
| `Everline Foods Pvt Ltd` | Quillon Agro India Private Limited, which used to have that name |
| `100137` | The company whose number ends in those digits |
| `bluepeak kerala` | Bluepeak companies in Kerala |
| `zomato foods` | A clear "no match", the word that failed, and a search that does work |

## Run it

There is nothing to install or build. You need Node 22 or later.

```
npm start      # serves the page
npm test       # checks the search against the real list
```

To put it online, host the folder as it is on GitHub Pages, Vercel or Netlify.

## How a search travels through the code

```
address bar / form  ->  src/app.js     reads the query and filters
                        src/search.js  finds and ranks companies
                          src/text.js  cleans words, measures how alike two words are
                          src/csv.js   reads data/companies.csv once, at load
results             <-  src/app.js     draws rows, or explains why there are none
```

`blue peek infra`, step by step:

1. The text becomes the words `blue`, `peek`, `infra`.
2. Each word is compared with the words that really occur in the list. `blue peek` means more joined up, as a misspelt `bluepeak`. `infra` is exact.
3. Only names containing both words stay. Current and old names are both searched.
4. Names are ranked by how much of the whole name was typed. Rare words such as "Bluepeak" count for more than common ones such as "Limited".
5. The best match opens as a full record: beside the list on a laptop, inside it on a phone.
6. State and status filters come last, so the page can say how many matches a filter is hiding.

## Choices

- **Runs in the browser.** 600 rows are about 60 KB, so there is no server to run or wait for. For millions of companies the same steps would move behind an API with a search index.
- **Every word that matters must match.** Otherwise "zomato foods" would list every food company and look like an answer. "Private" and "Limited" only change the order.
- **Corrections are shown, never silent.** On a company register, a confident wrong match is worse than none.
- **Indian spellings are folded together.** V/W, S/SH, I/EE and similar swaps are treated as the same sound before typing mistakes are counted.
- **Near-twins are pointed out.** 132 names in the list belong to more than one company. Each row shows state, date, capital, status and number, and the full record lists the companies it is easily confused with.
- **The company number is explained.** It is a code for listing, industry, state, year, type and serial number, so the record splits it into those parts.

## Limits

- Spelling repair only knows words that are in the list.
- Names typed in Hindi or another Indian script are not understood.
- A wrong first letter plus another mistake in a short word may be missed.
