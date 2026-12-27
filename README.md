# Company search

**[Open the live page](https://saket207.github.io/company-search/)**

Find a company by its name, old name or company number, even when the spelling is off. Built for FileSure's take-home project over their list of 600 made-up companies.

| You type | You get |
| --- | --- |
| `blue peek infra` | Bluepeak Infra companies, with a note saying how the spelling was read |
| `Everline Foods Pvt Ltd` | Quillon Agro India Private Limited, which used to have that name |
| `100137` | The company whose number ends in those digits |
| `bluepeak kerala` | Bluepeak companies in Kerala |
| `manthan struck off` | Manthan companies with the status "Strike Off" |
| `blupik` | Bluepeak companies, matched by how the word sounds |
| `zomato foods` | A clear "no match", the word that failed, and a search that does work |

It also shows all 600 companies as dots on a map of their states, which light up as you type. You can compare up to three companies side by side, sort, download the results as CSV, and share any search by its link. Press `/` to search and the arrow keys to walk through results.

## Run it

There is nothing to install or build. You need Node 22 or later.

```
npm start      # serves the page
npm test       # checks the search against the real list
```

To put it online, host the folder as it is on GitHub Pages, Vercel or Netlify. After changing a file, raise the `v=` numbers in `index.html` so returning visitors get the new version.

## How a search travels through the code

```
address bar / form  ->  src/app.js      reads the query and filters, owns what is on screen
                        src/search.js   finds, ranks, filters and sorts companies
                          src/text.js   cleans words, measures how alike two words are
                          src/csv.js    reads data/companies.csv once, at load
results             <-  src/app.js      draws rows, or explains why there are none
                          src/record.js one company in full, or several compared
                          src/map.js    the dots
                          src/dom.js    builds elements, writes dates and rupees
```

`blue peek infra`, step by step:

1. The text becomes the words `blue`, `peek`, `infra`.
2. Each word is compared with the words that really occur in the list. `blue peek` means more joined up, as a misspelt `bluepeak`. `infra` is exact.
3. Only names containing both words stay. Current and old names are both searched.
4. Names are ranked by how much of the whole name was typed. Rare words such as "Bluepeak" count for more than common ones such as "Limited".
5. The best match opens as a full record: beside the list on a laptop, inside it on a phone.
6. State and status filters come last, so the page can say how many matches a filter is hiding.

## Choices

- **No framework.** The page is plain HTML, CSS and JavaScript modules, so it loads fast and anyone can change it without a build step.
- **Runs in the browser.** 600 rows are about 60 KB, so there is no server to run or wait for. For millions of companies the same steps would move behind an API with a search index.
- **Every word that matters must match.** Otherwise "zomato foods" would list every food company and look like an answer. "Private" and "Limited" only change the order.
- **Corrections are shown, never silent.** On a company register, a confident wrong match is worse than none.
- **Indian spellings are folded together.** V/W, S/SH, I/EE and similar swaps are treated as the same sound before typing mistakes are counted.
- **A state or status can be typed.** "Struck off", "merged" and "liquidation" are understood as the statuses in the list. If that filter hides every match, the page says so instead of claiming the name does not exist.
- **Sound is the last resort.** A word is compared by sound only when no spelling is close, so it cannot push out a better match.
- **Near-twins are pointed out.** 132 names in the list belong to more than one company. Each row shows state, date, capital, status and number, and the full record lists the companies it is easily confused with. Comparing them highlights only what differs.
- **The company number is explained.** It is a code for listing, industry, state, year, type and serial number, so the record splits it into those parts.

## Limits

- The map groups states roughly by where they are. It is not drawn to scale.
- Spelling repair only knows words that are in the list.
- Names typed in Hindi or another Indian script are not understood.
- A wrong first letter plus another mistake in a short word may be missed.
