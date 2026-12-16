---
title: Single-cell replication and genomic diversity across a synthetic microbial consortium
authors:
  - name: Maya Lin
    affiliation: 1
  - name: Jordan Patel
    affiliation: [1, 2]
  - name: Elena Rostova
    affiliation: 2
    corresponding: true
affiliations:
  - Department of Microbial Systems Biology, Pacific Research Center
  - Computational Genomics Institute, Seattle, WA
date: 2026-12-16
correspondence: erostova@example.org
version:
  name: v1.0
links:
  - name: GitHub (paperpress)
    url: https://github.com/nahid18/paperpress
  - name: Supporting Information
    url: supplement/
citation: "Lin M, Patel J, Rostova E. 2026. Single-cell replication and genomic diversity across a synthetic microbial consortium. Demo Manuscript."
kind: paper
visibility: public
---

# Abstract

Uncultivated microbial populations harbor extensive strain-level heterogeneity, mobile genetic elements, and asynchronous cell-cycle states that bulk metagenomic assemblies average away. Here we present an interactive demonstration manuscript built with `paperpress`, illustrating how narrative prose, typeset equations, structured tables, and lightweight zero-framework ES-module figures can be compiled from plain Markdown into a single static web bundle with automatic high-DPI print and LaTeX fallbacks.

# Introduction

Microbial life spans vast phylogenetic and genomic diversity [@lennon2020; @koonin2008]. Although short- and long-read metagenomics reconstruct consensus metagenome-assembled genomes (MAGs), bulk sequencing obscures cell-to-cell linkage between host chromosomes, plasmids, active replication forks, and mobile elements [@zheng2022; @bowers2024].

Web-native scientific publishing offers a complementary medium: rather than freezing thousands of single-cell observations inside a raster bitmap, interactive figures allow readers to inspect individual cells, filter taxa, step through genomic profiles, and zoom into dense phylogenetic trees directly inside the narrative flow [@bostock2011].

:::figure{#fig:workflow src=figures/workflow.svg}
**Overview of the capsule single-cell genomics and web-manuscript pipeline.** Individual microbial cells are encapsulated, amplified in parallel, combinatorially indexed, and distilled via deterministic prep scripts into compact static JSON files rendered inline by zero-dependency ES modules.
:::

# Results

## Single-cell purity and uniform genome coverage

To quantify cross-capsule contamination and amplification evenness across a three-species mixture (*E. coli*, *V. natriegens*, and *B. subtilis*), we mapped single-cell reads against concatenated reference genomes ([@fig:purity]). Under idealized uniform amplification at mean sequencing depth $\lambda$, the expected fraction of reference bases covered at $\ge 1\times$ follows the Poisson zero-class complement:

$$
P(\text{depth} \ge 1) = 1 - e^{-\lambda}
$$

Real single-cell amplification departs modestly from this limit according to coverage dispersion; clicking species chips in [@fig:purity] filters both panels simultaneously, while hovering any capsule highlights its matched point across both views.

:::figure{#fig:purity component=fig-purity dataset=purity}
**Single-cell species purity and breadth of genome coverage.** **(A)** Reads aligning to *E. coli* versus *V. natriegens* or *B. subtilis* across 180 single capsules (called pure when $\ge 85\%$ of reads map to a single reference). **(B)** Genome coverage breadth ($\ge 1\times$) as a function of mean sequencing depth alongside the theoretical Poisson expectation ($1 - e^{-\lambda}$, dashed curve). Click species chips to filter; hover any cell to link observations across panels.
:::

## Coordinated chromosome replication dynamics

Fast-growing bacteria initiate multiple overlapping rounds of DNA replication before cell division completes. Ordering single cells by replication-fork progression reveals clean V-shaped copy-number gradients centered on the origin of replication ($\text{oriC}$) and tapering toward the terminus ($\text{ter}$). We quantify the instantaneous replication rate using the peak-to-trough ratio:

$$
\text{PTR} = \frac{\hat{d}(\text{oriC})}{\hat{d}(\text{ter})}
$$

To transmit all $140 \times 160 = 22{,}400$ genomic depth bins without bloating page load, the heatmap payload is quantized to 8-bit unsigned integers and Base64-encoded inside static JSON (`~30 KB`), then decoded directly into an HTML5 `<canvas>` image ([@fig:replication]).

:::figure{#fig:replication component=fig-replication dataset=replication}
**Single-cell chromosome replication profiles.** **(Top)** Smoothed $\log_2$ normalized coverage across 140 single cells ordered by replication fork position (origin centered at $0\text{ Mb}$, encoded as a compact Base64 `Uint8Array` heatmap). **(Bottom)** High-resolution 5 kb coverage profile of the hovered or pinned cell. Hover any row to preview, click to pin, or use the $\uparrow$/$\downarrow$ arrow keys to step cell-by-cell.
:::

## Scaling to hundreds of single-cell genomes

Across an environmental consortium of 600 single cells spanning six major phyla, completeness, assembly contiguity ($\text{N50}$), and gene count vary systematically with lineage and sequencing depth ([@fig:tracks]). Dragging across any track zooms smoothly into individual genomes, while phylum chips isolate specific clades. Detailed structural-variant carriage across strain groups is provided as a searchable interactive table in the Supporting Information ([@fig:s1-sv-table]).

:::figure{#fig:tracks component=fig-tracks dataset=tracks}
**Interactive multi-track genome quality across 600 single cells.** From top to bottom: phylum ribbon, genome completeness (%), assembly $\text{N50}$ (kb), and predicted coding sequences per cell. Drag across any track to zoom in, use `Ctrl`/`⌘` + scroll to zoom at the cursor, drag the overview scrollbar to pan, or click phylum chips to isolate a clade.
:::

## Quantitative summary across methods

Benchmark statistics comparing single-cell methods are summarized in [@tbl:benchmarks].

:::table{#tbl:benchmarks .small}
Summary performance metrics across synthetic consortium replicates (median and interquartile range).

| Method | Species Purity (%) | Median Completeness (%) | Median N50 (kb) | Gini Evenness |
| :--- | ---: | ---: | ---: | ---: |
| Conventional MDA | 91.4 (87.2–94.8) | 62.5 (44.1–78.3) | 18.4 (9.2–31.0) | 0.58 |
| Droplet WGA | 96.2 (93.8–98.1) | 79.8 (68.4–88.7) | 42.1 (25.6–64.5) | 0.34 |
| Capsule PTA | 98.7 (97.4–99.4) | 96.4 (91.2–98.9) | 112.6 (78.0–156.4) | 0.16 |
:::

# Discussion

Packaging interactive scientific figures as self-contained ES modules reading static JSON decouples computational analysis from web presentation. Because every interactive mount pairs with an automated 2× DPI static PNG fallback (`paperpress figures`), the exact same Markdown manuscript builds simultaneously into an interactive GitHub Pages website, a print-ready PDF (`paperpress pdf`), and a journal-submission LaTeX source (`paperpress tex`).

:::callout{title="Reproducibility note"}
All interactive panels in this demo manuscript run 100% client-side using `plotkit.js` (~6.6 KB) and `tipzoom.js` (~4.4 KB) with zero external runtime dependencies.
:::

# Methods

## Static data preparation {#sec:methods}

Analysis notebooks or scripts write compact JSON payloads into `viz/<component>/data/<dataset>.json`. High-density matrices are quantized linearly onto $[0, 255]$ and stored as Base64 `Uint8Array` strings for instant client-side decoding into `<canvas>` buffers.

## Typography and build system

Manuscripts are authored in CommonMark with GFM tables, `$...$` / `$$...$$` KaTeX math, BibTeX citations (`[@key]`), and `:::figure` / `:::table` directives. Styling separates structural rules (`press.css`) from theme tokens (`tokens.css`) set in self-hosted IBM Plex `.woff2` fonts.

# Acknowledgments

The design, tokenized layout, and single-source web/PDF/LaTeX architecture of `paperpress` are directly inspired by **`press`** from [Holotype](https://holotype.org/) ([`holotypebio/pinion`](https://github.com/holotypebio/pinion/blob/main/manuscript/README.md)) and the [Srivatsan Lab](https://github.com/SrivatsanLab) interactive manuscript [*Complete single-cell multiomics spanning the microbial tree of life*](https://www.srivatsan-lab.com/papers/microbial-scmultiomics/).

