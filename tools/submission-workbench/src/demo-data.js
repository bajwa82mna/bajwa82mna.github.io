import { setPngDpi, setJpegDpi } from './figure-dpi.js?v=33';

export const SYNTHETIC_DEMO = {
  banner: 'Synthetic Demo Dataset — Not a Real Submission',
  manuscript: {
    title: 'Alternative splicing of calmodulin-like (CML) calcium-sensor genes modulates heat-stress tolerance across Solanum and Pyrus',
    abstract: 'High-temperature episodes disrupt pollen viability, photosynthetic efficiency, and fruit quality across major horticultural crops, yet post-transcriptional mechanisms coordinating rapid calcium signalling during thermal acclimation remain incompletely resolved. Here we integrate comparative pangenome mining, strand-specific RNA-seq isoform quantification, and RT-qPCR validation across cultivated tomato (Solanum lycopersicum) and pear (Pyrus bretschneideri) exposed to acute and sustained heat stress. We identify conserved exon-skipping and intron-retention events in stress-responsive calmodulin-like (CML) gene family members that reshape EF-hand calcium-binding domains and correlate with ascorbate retention and membrane stability in ripening fruit. Functional perturbation of a candidate spliced CML isoform alters heat-shock transcription factor induction and oxidative stress tolerance without compromising baseline fruit set. Together, these cross-crop datasets highlight alternative splicing of calcium decoders as a tractable molecular target for breeding heat-resilient Solanum and Pyrus cultivars.',
    keywords: 'Solanum, Pyrus, calmodulin-like, CML, alternative splicing, heat stress, calcium signaling, fruit quality, abiotic stress, genomics',
  },
  primaryJournalId: 'plant-journal',
  backupJournalId: 'bmc-plant-biology',
  referencesBibtex: `@article{demo_valid_2019,
  author = {Munir, Shoaib and Liu, Hui and Xing, Yuzhi and Hussain, Sajid and Ouyang, Bo and Zhang, Yuyang and Li, Hanxia and Ye, Zhibiao},
  title = {Genome-wide characterization of calmodulin-like (CML) genes and abiotic stress expression profiles in horticultural crops},
  journal = {PLOS ONE},
  year = {2019},
  doi = {10.1371/journal.pone.0223116}
}

@article{demo_duplicate_2019,
  author = {Munir, Shoaib and Liu, Hui and Xing, Yuzhi},
  title = {Genome-wide characterization of calmodulin-like (CML) genes and abiotic stress expression profiles in horticultural crops},
  journal = {PLOS ONE},
  year = {2019},
  doi = {https://doi.org/10.1371/journal.pone.0223116}
}

@article{demo_malformed_doi_2024,
  author = {Kaur, Amandeep and Patel, Rakesh},
  title = {Heat-induced alternative splicing dynamics in Solanum reproductive tissues},
  journal = {Plant Physiology},
  year = {2024},
  doi = {10.1000/invalid..doi}
}

@article{demo_missing_year_truncated,
  author = {Chen, L. et al.},
  title = {Comparative chloroplast RNA maturation and heat acclimation in Pyrus cultivars},
  journal = {Horticulture Research}
}

@article{demo_identifiers_2025,
  author = {Carberry, Josiah and Wang, Mei},
  title = {Calcium decoding and ascorbate homeostasis under thermal stress in tomato fruit},
  journal = {BMC Plant Biology},
  year = {2025},
  issn = {1471-2229},
  orcid = {0000-0002-1825-0097},
  note = {Cross-check ISSN 1471-2229 (valid) vs typo ISSN 1471-2220 (invalid checksum); ORCID 0000-0002-1825-0097}
}

@article{demo_retraction_fixture,
  author = {Synthetic, Author and Example, Researcher},
  title = {[Demo Retraction Fixture] Synthetic thermal-stress biomarker panel for offline retraction-alert verification},
  journal = {Journal of Synthetic Plant Fixtures},
  year = {2022},
  doi = {10.5555/demo-retraction-fixture-001},
  note = {[Demo Retraction Fixture] Offline demonstration entry to verify retraction-alert UI without external network traffic.}
}`,
};

function canvasToBytes(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async blob => {
      if (!blob) return reject(new Error('Canvas encoding failed'));
      const buf = await blob.arrayBuffer();
      resolve(new Uint8Array(buf));
    }, mime, quality);
  });
}

export async function generateDemoFigures() {
  // Fig 1: 600x400 PNG (85 DPI at 180mm -> triggers Action Needed + non-upscaling warning)
  const c1 = document.createElement('canvas');
  c1.width = 600;
  c1.height = 400;
  const g1 = c1.getContext('2d');
  g1.fillStyle = '#f8f7f1';
  g1.fillRect(0, 0, 600, 400);
  g1.fillStyle = '#192b25';
  g1.font = 'bold 20px sans-serif';
  g1.fillText('Synthetic Demo Fig. 1 — CML Isoform Heat-Stress Heatmap', 24, 38);
  const cols = ['#155d48', '#2c7a5f', '#63a877', '#e6c27a', '#d97b48', '#b8422a'];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 10; c++) {
      g1.fillStyle = cols[(r * 3 + c) % cols.length];
      g1.fillRect(80 + c * 48, 70 + r * 44, 42, 36);
    }
    g1.fillStyle = '#192b25';
    g1.font = '13px sans-serif';
    g1.fillText(`CML-${r + 1}`, 24, 94 + r * 44);
  }
  g1.fillStyle = '#4e6258';
  g1.font = '13px sans-serif';
  g1.fillText('600 × 400 px (synthetic low-res demo — triggers DPI action warning)', 24, 372);
  const pngRaw = await canvasToBytes(c1, 'image/png');
  const pngBytes = setPngDpi(pngRaw, 72);

  // Fig 2: 2126x1500 JPEG (300 DPI at 180mm -> passes 180mm @ 300 DPI)
  const c2 = document.createElement('canvas');
  c2.width = 2126;
  c2.height = 1500;
  const g2 = c2.getContext('2d');
  g2.fillStyle = '#ffffff';
  g2.fillRect(0, 0, 2126, 1500);
  g2.strokeStyle = '#192b25';
  g2.lineWidth = 4;
  g2.strokeRect(48, 48, 2030, 1404);
  g2.fillStyle = '#192b25';
  g2.font = 'bold 54px sans-serif';
  g2.fillText('Synthetic Demo Fig. 2 — Print-Ready Solanum / Pyrus Splicing Panel', 100, 150);
  const bars = [
    ['Solanum Control', 420, '#155d48'],
    ['Solanum 42°C (6h)', 890, '#9b492b'],
    ['Pyrus Control', 380, '#2c7a5f'],
    ['Pyrus 42°C (6h)', 760, '#c9653b'],
  ];
  bars.forEach(([label, h, color], i) => {
    const x = 180 + i * 440;
    const y = 1220 - h;
    g2.fillStyle = color;
    g2.fillRect(x, y, 240, h);
    g2.fillStyle = '#192b25';
    g2.font = '34px sans-serif';
    g2.fillText(label, x - 20, 1290);
  });
  g2.fillStyle = '#4e6258';
  g2.font = '34px sans-serif';
  g2.fillText('2126 × 1500 px — passes 180 mm @ 300 DPI with embedded JFIF DPI bytes', 100, 1385);
  const jpgRaw = await canvasToBytes(c2, 'image/jpeg', 0.92);
  const jpgBytes = setJpegDpi(jpgRaw, 300);

  return [
    {
      name: 'Demo_Fig1_LowRes_Heatmap.png',
      type: 'image/png',
      size: pngBytes.byteLength,
      width: 600,
      height: 400,
      bytes: pngBytes,
      previewUrl: URL.createObjectURL(new Blob([pngBytes], { type: 'image/png' })),
    },
    {
      name: 'Demo_Fig2_PrintReady_Panel.jpg',
      type: 'image/jpeg',
      size: jpgBytes.byteLength,
      width: 2126,
      height: 1500,
      bytes: jpgBytes,
      previewUrl: URL.createObjectURL(new Blob([jpgBytes], { type: 'image/jpeg' })),
    },
  ];
}
