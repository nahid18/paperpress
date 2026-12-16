// Deterministic synthetic data generator for the demo paper's interactive figures.
// Mirrors the tools/prep/*.py workflow: distills analyses into render-ready JSON
// (including Base64-encoded Uint8Array matrices for <canvas> heatmaps).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Simple deterministic PRNG (Mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng) {
  const u = Math.max(1e-9, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function writeJson(relPath, obj) {
  const full = path.join(here, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(obj), "utf8");
  const kb = (fs.statSync(full).size / 1024).toFixed(1);
  console.log(`wrote ${relPath} (${kb} KB)`);
}

// 1. Figure 2: Species purity & Poisson breadth-vs-depth (purity.json)
{
  const rng = mulberry32(42);
  const species = [
    { id: "ecoli", name: "Escherichia coli", short: "E. coli", color: "#5e9ad6", shape: "circle" },
    { id: "vnat", name: "Vibrio natriegens", short: "V. natriegens", color: "#3f8f5c", shape: "square" },
    { id: "bsub", name: "Bacillus subtilis", short: "B. subtilis", color: "#d97530", shape: "triangle" },
    { id: "mixed", name: "Mixed", short: "Mixed", color: "#6852a8", shape: "diamond" },
  ];
  const cells = [];
  for (let i = 0; i < 180; i++) {
    const bucket = i < 62 ? "ecoli" : i < 122 ? "vnat" : i < 171 ? "bsub" : "mixed";
    const depth = +(0.25 * Math.pow(120, rng())).toFixed(2);
    const totalReads = Math.round(depth * 24000 * (0.85 + 0.3 * rng()));
    let rE = 0, rOther = 0;
    if (bucket === "ecoli") {
      const frac = 0.94 + 0.055 * rng();
      rE = Math.round(totalReads * frac);
      rOther = Math.max(12, totalReads - rE);
    } else if (bucket === "vnat" || bucket === "bsub") {
      const frac = 0.93 + 0.065 * rng();
      rOther = Math.round(totalReads * frac);
      rE = Math.max(10, totalReads - rOther);
    } else {
      const frac = 0.3 + 0.4 * rng();
      rE = Math.round(totalReads * frac);
      rOther = totalReads - rE;
    }
    const purity = +((Math.max(rE, rOther) / (rE + rOther)) * 100).toFixed(1);
    const poisson = 1 - Math.exp(-depth);
    const penalty = bucket === "mixed" ? 0.14 : 0.04 + 0.045 * rng();
    const covered = +(Math.max(2, Math.min(99.8, (poisson - penalty * Math.exp(-depth / 12)) * 100))).toFixed(2);
    const gini = +(0.11 + 0.12 * rng() + (bucket === "mixed" ? 0.14 : 0)).toFixed(3);
    cells.push({
      id: `CAP_${String(i + 1).padStart(3, "0")}`,
      sp: bucket,
      rE,
      rOther,
      purity,
      depth,
      covered,
      gini,
    });
  }
  writeJson("viz/fig-purity/data/purity.json", { species, cells });
}

// 2. Figure 3: Base64 Uint8Array single-cell replication heatmap (replication.json)
{
  const rng = mulberry32(1337);
  const nCells = 140;
  const nBins = 160;
  const cells = [];
  const raw = new Uint8Array(nCells * nBins);

  for (let r = 0; r < nCells; r++) {
    const progress = r / (nCells - 1); // ordered by fork progression
    const multi = progress > 0.58;
    const forkMb = +(0.15 + progress * 1.35).toFixed(2);
    const ptr = +(1.18 + progress * 2.15 + 0.12 * randn(rng)).toFixed(2);
    const amp = Math.log2(Math.max(1.05, ptr));
    for (let b = 0; b < nBins; b++) {
      // Position from -1.6 Mb (ter) through 0 (ori) to +1.6 Mb (ter)
      const dist = Math.abs((b / (nBins - 1)) * 2 - 1); // 0 at ori, 1 at ter
      const forkNorm = forkMb / 1.6;
      const step = 1 / (1 + Math.exp((dist - forkNorm) * 10));
      let val = (step - 0.5) * amp * 1.45;
      if (multi) {
        const innerStep = 1 / (1 + Math.exp((dist - forkNorm * 0.45) * 14));
        val += innerStep * 0.42;
      }
      val += 0.08 * randn(rng);
      // Quantize [-1.2, +1.2] -> [0, 255]
      const q = Math.max(0, Math.min(255, Math.round(((val + 1.2) / 2.4) * 255)));
      raw[r * nBins + b] = q;
    }
    cells.push({
      id: `VN_${String(r + 1).padStart(3, "0")}`,
      forkMb,
      ptr: Math.max(1.05, ptr),
      state: multi ? "Multifork" : "Single fork",
    });
  }

  writeJson("viz/fig-replication/data/replication.json", {
    nCells,
    nBins,
    minVal: -1.2,
    maxVal: 1.2,
    spanMb: 3.2,
    enc: "u8",
    matrix: Buffer.from(raw).toString("base64"),
    cells,
  });
}

// 3. Figure 4: 600 single-cell genomes across 6 phyla (tracks.json)
{
  const rng = mulberry32(2026);
  const phyla = [
    { name: "Pseudomonadota", color: "#3f7f5f", count: 145, baseN50: 120, baseGenes: 3400 },
    { name: "Desulfobacterota", color: "#d97530", count: 110, baseN50: 85, baseGenes: 2950 },
    { name: "Bacteroidota", color: "#4c78a8", count: 105, baseN50: 105, baseGenes: 3150 },
    { name: "Planctomycetota", color: "#c94c4c", count: 90, baseN50: 78, baseGenes: 4200 },
    { name: "Patescibacteriota", color: "#d4a72c", count: 80, baseN50: 52, baseGenes: 980 },
    { name: "Halobacteriota", color: "#7b62a8", count: 70, baseN50: 96, baseGenes: 2650 },
  ];
  const genomes = [];
  let idx = 0;
  for (let pi = 0; pi < phyla.length; pi++) {
    const p = phyla[pi];
    for (let j = 0; j < p.count; j++) {
      idx++;
      const comp = Math.max(38, Math.min(99.8, 88 + 11 * randn(rng)));
      const n50 = Math.max(8, Math.round(p.baseN50 * Math.exp(0.42 * randn(rng))));
      const genes = Math.max(420, Math.round(p.baseGenes * (0.72 + 0.56 * rng()) * (comp / 100)));
      const novel = rng() < 0.32 ? 1 : 0;
      genomes.push([
        `MAG_${String(idx).padStart(4, "0")}`,
        pi,
        +comp.toFixed(1),
        n50,
        genes,
        novel,
      ]);
    }
  }
  writeJson("viz/fig-tracks/data/tracks.json", {
    phyla: phyla.map(({ name, color }) => ({ name, color })),
    // columns: [id, phylumIdx, completeness, n50_kb, genes, isNovel]
    genomes,
  });
}

// 4. Supplement Figure S1: Searchable Structural Variant Table (sv_loci.json)
{
  const rows = [
    { group: "SVG-01", locus: "SV01_DRT2", class: "Anti-phage defense", site: "tRNA-Arg", length_kb: 14.2, genes: 11, carriage: 0.42, lo: 0.34, hi: 0.51, cells: 118, defense: true, prophage: false, plasmid: false, notes: "Defense-associated reverse transcriptase with flanking ncRNA template" },
    { group: "SVG-01", locus: "SV01_INT3", class: "Metabolic island", site: "tRNA-Leu", length_kb: 28.6, genes: 24, carriage: 0.67, lo: 0.58, hi: 0.75, cells: 118, defense: false, prophage: false, plasmid: false, notes: "Siderophore biosynthesis and TonB-dependent iron uptake operon" },
    { group: "SVG-02", locus: "SV02_PHI1", class: "Prophage", site: "tRNA-Ser", length_kb: 41.8, genes: 53, carriage: 0.23, lo: 0.16, hi: 0.32, cells: 94, defense: false, prophage: true, plasmid: false, notes: "Intact Mu-like siphovirus; active lytic burst in 4 co-assayed cells" },
    { group: "SVG-02", locus: "SV02_CRISPR", class: "Anti-phage defense", site: "cas-cluster", length_kb: 9.4, genes: 7, carriage: 0.81, lo: 0.72, hi: 0.88, cells: 94, defense: true, prophage: false, plasmid: false, notes: "Type I-F CRISPR-Cas array with 38 polymorphic spacers" },
    { group: "SVG-03", locus: "SV03_PLAS1", class: "Conjugative plasmid", site: "extrachromosomal", length_kb: 63.5, genes: 68, carriage: 0.36, lo: 0.27, hi: 0.46, cells: 89, defense: true, prophage: false, plasmid: true, notes: "Shared across 3 sympatric Pseudomonadota lineages; encodes CBASS" },
    { group: "SVG-03", locus: "SV03_RM4", class: "Anti-phage defense", site: "tRNA-Met", length_kb: 11.7, genes: 9, carriage: 0.54, lo: 0.44, hi: 0.64, cells: 89, defense: true, prophage: false, plasmid: false, notes: "Type I restriction-modification cassette with invertible specificity subunit" },
    { group: "SVG-04", locus: "SV04_DGR1", class: "Diversity-generating", site: "intergenic", length_kb: 6.1, genes: 4, carriage: 0.74, lo: 0.63, hi: 0.83, cells: 76, defense: false, prophage: true, plasmid: false, notes: "Adenine-mutagenizing retroelement targeting C-type lectin tail fiber" },
    { group: "SVG-05", locus: "SV05_PLAS2", class: "Mobilizable plasmid", site: "extrachromosomal", length_kb: 19.3, genes: 21, carriage: 0.48, lo: 0.37, hi: 0.59, cells: 82, defense: false, prophage: false, plasmid: true, notes: "High-copy domesticated plasmid carrying heavy-metal efflux pumps" },
    { group: "SVG-05", locus: "SV05_RETRON", class: "Anti-phage defense", site: "tRNA-Val", length_kb: 8.5, genes: 6, carriage: 0.29, lo: 0.20, hi: 0.40, cells: 82, defense: true, prophage: false, plasmid: false, notes: "Retron-Eco1 homolog paired with toxin-antitoxin effector" },
    { group: "SVG-06", locus: "SV06_CAPS", class: "Surface polysaccharide", site: "rfb-locus", length_kb: 24.0, genes: 19, carriage: 0.59, lo: 0.47, hi: 0.70, cells: 71, defense: false, prophage: false, plasmid: false, notes: "O-antigen glycosylation cassette exchanged via homologous recombination" },
  ];
  writeJson("viz/fig-sv-table/data/sv_loci.json", { rows });
}
