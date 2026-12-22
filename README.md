# Triplicate

Plan a lab experiment before you start it. Triplicate tells you which controls you need, how many independent samples to use, where each one goes on the plate and which statistical test fits. It also warns you about mistakes that are hard to fix later, such as counting repeat wells as separate samples.

![Triplicate showing a 96-well plate, the plan and its review](docs/screenshot.png)

The name is a reminder: three wells of the same sample are a triplicate, not three samples.

It works offline. Your plans stay on your computer.

## What it covers

| | |
|---|---|
| Methods | Cell viability, ELISA and protein assays, qPCR, enzyme assays, western blots, or your own |
| Questions | Do groups differ? Which dose works (IC50, EC50)? |
| Layouts | 6 to 384-well plates and 10 to 15-lane gels, randomised, with controls and standards |
| Output | Printable bench sheet, plate layout as CSV, text for your methods section |

## Use it

**On Windows:** get the installer or the zip from [Releases](https://github.com/varunnikam/Biomathica-triplicate/releases). The app is not signed, so Windows may warn you the first time you open it. If it does, choose "More info", then "Run anyway".

**In a browser:** download the source code and open `app/index.html`. There is nothing to install.

**From source as a desktop app:** with [Node.js](https://nodejs.org) 22 or newer, run

```
npm install
npm start
```

`npm run dist` builds the Windows installer and a zip version. Every push also builds and tests both on GitHub, under Actions.

## How the numbers are worked out

- Two separate groups: power of the two-sided t test with equal spread (noncentral t). The suggested test is Welch, which needs about the same n when the spread is similar.
- Three or more separate groups: power for one given pair in Tukey's test.
- Matched samples: power of the paired t test. With several conditions, the 5% is shared equally between the comparisons with the first group (Bonferroni), which is slightly cautious.
- Yes or no answers: exact power of Fisher's test.
- IC50 comparisons: the same t test methods on log10 IC50.

The tests compare these with SciPy and statsmodels. `test/make_reference.py` creates the reference values. Triplicate never suggests fewer than 3 independent samples.

It does not calculate sample sizes for matched yes or no answers, for designs with two factors, or for samples nested in groups such as litters or cages. Ask a statistician about those. The checks are advice and do not replace your own judgement or your lab's rules.

## Sources

- Lazic, Clarke-Williams and Munafò (2018), What exactly is 'N' in cell culture and animal experiments? PLoS Biology 16(4): e2005282. <https://doi.org/10.1371/journal.pbio.2005282>
- Bustin et al. (2009), The MIQE guidelines. Clinical Chemistry 55(4): 611-622. <https://doi.org/10.1373/clinchem.2008.112797>
- Bustin et al. (2010), MIQE précis. BMC Molecular Biology 11: 74. <https://doi.org/10.1186/1471-2199-11-74>
- Assay Guidance Manual, NCBI Bookshelf. <https://www.ncbi.nlm.nih.gov/books/NBK558077/>

## Tests

`npm test` checks the maths and the planning rules. `npm run test:app` opens the desktop app and uses it.

To compare groups or fit curves once you have your data, see [Halfmax](https://github.com/varunnikam/Biomathica-halfmax), our curve fitting and statistics tool.

## Contact

contact@biomathica.com

## Licence

Apache License 2.0. The Archivo font is under the SIL Open Font License 1.1.
