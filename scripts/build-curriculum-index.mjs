import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// ============================================================================
// AUTHORITATIVE CURRICULUM CATALOG (Floors 1-7, Topics 1-34, Master m1-m7)
// Single source used to generate the compact edge/serverless curriculum index.
// ============================================================================

export const FLOOR_SEEDS = [
  {
    id: 1,
    phaseTitle: 'Fase 1: Fondasi matematika, statistik, dan Python',
    shortTitle: 'Lantai 1: Katakomba Fondasi',
    bossName: 'Raja Matematika',
    isOptional: false,
  },
  {
    id: 2,
    phaseTitle: 'Fase 2: Machine learning klasik',
    shortTitle: 'Lantai 2: Hutan Golem Klasik',
    bossName: 'Golem Hutan Keputusan',
    isOptional: false,
  },
  {
    id: 3,
    phaseTitle: 'Fase 3: Deep learning',
    shortTitle: 'Lantai 3: Kuil Hydra Neural',
    bossName: 'Hydra Arsitek Neural',
    isOptional: false,
  },
  {
    id: 4,
    phaseTitle: 'Fase 4: Penerapan untuk AI dan IoT',
    shortTitle: 'Lantai 4: Bengkel Mecha-Bot IoT',
    bossName: 'Kolosus Mecha-IoT',
    isOptional: false,
  },
  {
    id: 5,
    phaseTitle: 'Fase 5: Kompetensi dunia nyata',
    shortTitle: 'Lantai 5: Aula Guild (Guild Quests)',
    bossName: 'Raja Deadline Agung',
    isOptional: false,
  },
  {
    id: 6,
    phaseTitle: 'Lantai 6: Menara Master',
    shortTitle: 'Lantai 6: Menara Master',
    bossName: 'Penjaga Puncak Menara Master',
    isOptional: false,
  },
  {
    id: 7,
    phaseTitle: 'Ekspansi Opsional: Sayap GenAI & Agen',
    shortTitle: 'Lantai 7: Sayap GenAI & Agen (DLC)',
    bossName: 'Ilusionis Halusinasi Agung',
    isOptional: true,
  },
];

export const TOPIC_SEEDS = [
  // Floor 1
  {
    key: '1',
    numericId: 1,
    floorId: 1,
    name: 'Matematika dasar',
    scope: 'pecahan, persen, fungsi, grafik, eksponensial e^x, logaritma ln & log2',
    understandingSign:
      'Bisa membaca grafik, menyederhanakan rumus, dan memahami intuisi e^x serta ln/log2',
    keywords: [
      'pecahan',
      'persen',
      'fungsi',
      'grafik',
      'garis lurus',
      'kemiringan',
      'eksponensial',
      'logaritma',
      'ln',
      'log2',
      'matematika dasar',
    ],
  },
  {
    key: '2',
    numericId: 2,
    floorId: 1,
    name: 'Probabilitas dan statistik deskriptif',
    scope: 'rata-rata, median, varians, probabilitas bersyarat, Teorema Bayes',
    understandingSign: 'Bisa menjelaskan Teorema Bayes dengan contoh sendiri',
    keywords: [
      'probabilitas',
      'peluang',
      'rata-rata',
      'mean',
      'median',
      'varians',
      'standar deviasi',
      'outlier',
      'bayes',
      'teorema bayes',
      'bersyarat',
    ],
  },
  {
    key: '3',
    numericId: 3,
    floorId: 1,
    name: 'Statistik inferensial',
    scope:
      'distribusi (normal, binomial), uji hipotesis, p-value, confidence interval, korelasi, regresi sederhana',
    understandingSign: 'Bisa menjelaskan arti p-value tanpa salah',
    keywords: [
      'distribusi normal',
      'binomial',
      'uji hipotesis',
      'hipotesis',
      'p-value',
      'pvalue',
      'confidence interval',
      'korelasi',
      'regresi sederhana',
      'signifikansi',
      'a/b test',
    ],
  },
  {
    key: '4',
    numericId: 4,
    floorId: 1,
    name: 'Aljabar linear',
    scope: 'vektor, matriks, perkalian matriks, eigenvalue, SVD',
    understandingSign: 'Bisa menghitung perkalian matriks dan menjelaskan fungsinya di ML',
    keywords: [
      'aljabar linear',
      'vektor',
      'matriks',
      'perkalian matriks',
      'dot product',
      'eigenvalue',
      'eigenvector',
      'svd',
      'dekomposisi',
    ],
  },
  {
    key: '5',
    numericId: 5,
    floorId: 1,
    name: 'Kalkulus',
    scope: 'turunan, turunan parsial, gradien, aturan rantai',
    understandingSign: 'Bisa menurunkan fungsi sederhana dan menjelaskan gradien',
    keywords: [
      'kalkulus',
      'turunan',
      'turunan parsial',
      'gradien',
      'gradient',
      'aturan rantai',
      'chain rule',
      'gradient descent',
      'learning rate',
    ],
  },
  {
    key: '6',
    numericId: 6,
    floorId: 1,
    name: 'Python untuk data',
    scope: 'Python dasar, NumPy, pandas, matplotlib',
    understandingSign: 'Bisa membersihkan dan memvisualisasikan satu dataset',
    keywords: [
      'python dasar',
      'python untuk data',
      'numpy',
      'pandas',
      'dataframe',
      'matplotlib',
      'histogram',
      'scatter',
      'groupby',
      'isna',
      'slicing',
      'list',
      'dict',
    ],
  },
  // Floor 2
  {
    key: '7',
    numericId: 7,
    floorId: 2,
    name: 'Alur kerja ML',
    scope: 'pembersihan data, split train/val/test, preprocessing, feature engineering',
    understandingSign: 'Bisa menyiapkan data tanpa kebocoran data (data leakage)',
    keywords: [
      'data leakage',
      'kebocoran data',
      'train test split',
      'train/val/test',
      'preprocessing',
      'normalisasi',
      'standarisasi',
      'min-max',
      'z-score',
      'feature engineering',
      'scaling',
    ],
  },
  {
    key: '8',
    numericId: 8,
    floorId: 2,
    name: 'Regresi linear dan logistik',
    scope:
      'fungsi loss (MSE, log-loss), gradient descent, sigmoid, softmax multi-kelas, interpretasi koefisien',
    understandingSign:
      'Bisa membuat regresi logistik dari nol dan membedakan Sigmoid vs Softmax',
    keywords: [
      'regresi linear',
      'regresi logistik',
      'logistic regression',
      'linear regression',
      'mse',
      'log loss',
      'log-loss',
      'sigmoid',
      'softmax',
      'cross-entropy',
      'koefisien',
    ],
  },
  {
    key: '9',
    numericId: 9,
    floorId: 2,
    name: 'Evaluasi model',
    scope:
      'confusion matrix, precision, recall, F1, ROC-AUC, PR-AUC, MAE/RMSE/R2, cross-validation, bias-variance, L1/L2 regularisasi',
    understandingSign:
      'Bisa mendiagnosis overfitting dari kurva latih vs uji dan memilih metrik yang tepat',
    keywords: [
      'evaluasi',
      'confusion matrix',
      'precision',
      'recall',
      'f1',
      'roc',
      'roc-auc',
      'pr-auc',
      'cross-validation',
      'overfitting',
      'underfitting',
      'bias-variance',
      'mae',
      'rmse',
      'r2',
      'regularisasi',
      'l1',
      'l2',
      'lasso',
      'ridge',
      'early stopping',
    ],
  },
  {
    key: '10',
    numericId: 10,
    floorId: 2,
    name: 'Model berbasis pohon dan lainnya',
    scope: 'decision tree, Gini, entropi, random forest, gradient boosting, SVM, k-NN',
    understandingSign: 'Bisa memilih model dan menjelaskan alasannya',
    keywords: [
      'decision tree',
      'pohon keputusan',
      'gini',
      'entropi',
      'information gain',
      'random forest',
      'gradient boosting',
      'xgboost',
      'svm',
      'support vector',
      'margin',
      'kernel trick',
      'knn',
      'k-nn',
    ],
  },
  {
    key: '11',
    numericId: 11,
    floorId: 2,
    name: 'Unsupervised learning',
    scope: 'k-means, PCA, reduksi dimensi',
    understandingSign: 'Bisa menjelaskan kapan clustering menyesatkan',
    keywords: [
      'unsupervised',
      'clustering',
      'klaster',
      'k-means',
      'kmeans',
      'centroid',
      'pca',
      'reduksi dimensi',
      'principal component',
    ],
  },
  // Floor 3
  {
    key: '12',
    numericId: 12,
    floorId: 3,
    name: 'Neural network dari nol',
    scope:
      'neuron, MLP, fungsi aktivasi (ReLU, sigmoid), backpropagation, optimizer (SGD, Adam), mini-batch & epoch',
    understandingSign: 'Bisa membuat neural network kecil hanya dengan NumPy',
    keywords: [
      'neural network',
      'jaringan saraf',
      'neuron',
      'mlp',
      'perceptron',
      'aktivasi',
      'relu',
      'backpropagation',
      'backprop',
      'sgd',
      'adam',
      'optimizer',
      'mini-batch',
      'epoch',
      'inisialisasi bobot',
    ],
  },
  {
    key: '13',
    numericId: 13,
    floorId: 3,
    name: 'PyTorch',
    scope: 'tensor, autograd, nn.Module, DataLoader, training loop, model.eval, state_dict',
    understandingSign: 'Bisa melatih model dengan loop sendiri di PyTorch',
    keywords: [
      'pytorch',
      'torch',
      'tensor',
      'autograd',
      'zero_grad',
      'backward',
      'optimizer.step',
      'nn.module',
      'nn.linear',
      'dataloader',
      'model.eval',
      'no_grad',
      'state_dict',
      'crossentropyloss',
    ],
  },
  {
    key: '14',
    numericId: 14,
    floorId: 3,
    name: 'CNN',
    scope:
      'konvolusi, kernel, stride, padding, pooling, klasifikasi gambar, transfer learning, augmentasi data, ResNet skip connection',
    understandingSign: 'Bisa melatih klasifikasi gambar dengan model pralatih',
    keywords: [
      'cnn',
      'konvolusi',
      'convolutional',
      'conv2d',
      'kernel',
      'filter',
      'stride',
      'padding',
      'pooling',
      'max pooling',
      'transfer learning',
      'fine-tune',
      'klasifikasi gambar',
      'augmentasi',
      'data augmentation',
      'resnet',
      'skip connection',
    ],
  },
  {
    key: '15',
    numericId: 15,
    floorId: 3,
    name: 'RNN dan LSTM',
    scope: 'data urutan, hidden state, gerbang LSTM, data sensor time series',
    understandingSign: 'Bisa memprediksi data sensor sederhana',
    keywords: [
      'rnn',
      'lstm',
      'gru',
      'recurrent',
      'hidden state',
      'gerbang lupa',
      'forget gate',
      'time series',
      'urutan',
      'sequence',
      'window',
      'vanishing gradient',
    ],
  },
  {
    key: '16',
    numericId: 16,
    floorId: 3,
    name: 'Transformer',
    scope:
      'self-attention (Q, K, V, sqrt(d_k)), multi-head attention, LayerNorm, residual, causal masking, encoder-decoder, model bahasa',
    understandingSign:
      'Bisa menjelaskan self-attention dan multi-head attention dengan gambar sendiri',
    keywords: [
      'transformer',
      'attention',
      'self-attention',
      'multi-head',
      'query',
      'key',
      'value',
      'positional encoding',
      'causal mask',
      'causal masking',
      'layernorm',
      'encoder',
      'decoder',
    ],
  },
  {
    key: '17',
    numericId: 17,
    floorId: 3,
    name: 'Praktik training',
    scope:
      'dropout, batch norm, AdamW weight decay, tuning hyperparameter, learning rate schedule, debugging loss',
    understandingSign: 'Bisa memperbaiki model yang tidak mau belajar',
    keywords: [
      'dropout',
      'batch norm',
      'batchnorm',
      'hyperparameter',
      'learning rate schedule',
      'cosine',
      'warmup',
      'adamw',
      'weight decay',
      'gradient clipping',
      'exploding gradient',
      'debugging training',
    ],
  },
  // Floor 4
  {
    key: '18',
    numericId: 18,
    floorId: 4,
    name: 'MLOps dasar',
    scope:
      'versi data dan model, pengemasan, deployment API, throughput/latensi, monitoring & data drift',
    understandingSign: 'Bisa men-deploy satu model sebagai layanan',
    keywords: [
      'mlops',
      'deployment',
      'deploy',
      'serving',
      'docker',
      'container',
      'monitoring',
      'data drift',
      'concept drift',
      'latensi',
      'latency',
      'throughput',
      'mlflow',
      'model registry',
    ],
  },
  {
    key: '19',
    numericId: 19,
    floorId: 4,
    name: 'Edge AI / TinyML',
    scope: 'kuantisasi (FP32 ke INT8), pruning, TensorFlow Lite / LiteRT, mikrokontroler',
    understandingSign: 'Bisa menjalankan model kecil di perangkat embedded',
    keywords: [
      'edge ai',
      'tinyml',
      'kuantisasi',
      'quantization',
      'int8',
      'fp32',
      'pruning',
      'tflite',
      'tensorflow lite',
      'litert',
      'mikrokontroler',
      'microcontroller',
      'ram',
      'flash',
    ],
  },
  {
    key: '20',
    numericId: 20,
    floorId: 4,
    name: 'Proyek end-to-end',
    scope: 'dari data sensor sampai model berjalan di perangkat, anggaran latensi, fallback sistem',
    understandingSign: 'Ada hasil yang bisa didemokan dan dijelaskan',
    keywords: [
      'end-to-end',
      'latency budget',
      'anggaran latensi',
      'bottleneck',
      'real-time',
      'waktu nyata',
      'integrasi sensor',
      'aktuator',
    ],
  },
  // Floor 5
  {
    key: '21',
    numericId: 21,
    floorId: 5,
    name: 'Rekayasa perangkat lunak',
    scope: 'Git, branch, commit, .gitignore, terminal Linux, struktur kode, pengujian otomatis, API dasar',
    understandingSign: 'Proyek ada di repositori Git dengan riwayat commit rapi dan tes dasar',
    keywords: [
      'git',
      'github',
      'commit',
      'branch',
      'merge',
      'pull request',
      'gitignore',
      'terminal',
      'linux',
      'unit test',
      'testing',
      'rest api',
      'fastapi',
    ],
  },
  {
    key: '22',
    numericId: 22,
    floorId: 5,
    name: 'Data nyata',
    scope: 'pengumpulan, pelabelan konsisten, data kotor, sensor macet, kelas tidak seimbang',
    understandingSign: 'Punya dataset sendiri dari sensor beserta catatan kualitasnya',
    keywords: [
      'data nyata',
      'pelabelan',
      'labeling',
      'imbalanced',
      'tidak seimbang',
      'class weight',
      'bobot kelas',
      'data kotor',
      'sensor macet',
      'kualitas data',
    ],
  },
  {
    key: '23',
    numericId: 23,
    floorId: 5,
    name: 'Elektronika dan firmware',
    scope: 'sensor, mikrokontroler (ESP32), ADC, MQTT, I2C, daya baterai, kalibrasi, Nyquist',
    understandingSign: 'Sensor terbaca dan datanya terkirim stabil selama 24 jam',
    keywords: [
      'elektronika',
      'firmware',
      'esp32',
      'adc',
      'mqtt',
      'qos',
      'i2c',
      'sda',
      'scl',
      'pull-up',
      'kalibrasi',
      'baterai',
      'nyquist',
      'sampling rate',
    ],
  },
  {
    key: '24',
    numericId: 24,
    floorId: 5,
    name: 'Metodologi evaluasi',
    scope: 'baseline sederhana, analisis kesalahan (error analysis), reproduksibilitas, random seed',
    understandingSign: 'Tiap proyek punya baseline sederhana dan daftar kesalahan terbesar',
    keywords: [
      'baseline',
      'error analysis',
      'analisis kesalahan',
      'reproduksibilitas',
      'reproducibility',
      'random seed',
      'seed',
    ],
  },
  {
    key: '25',
    numericId: 25,
    floorId: 5,
    name: 'Debugging dan ketahanan demo',
    scope: 'logging, rencana cadangan (fallback), video cadangan, latihan dengan tenggat',
    understandingSign: 'Demo tetap jalan saat jaringan atau sensor gagal, ada video cadangan',
    keywords: [
      'debugging',
      'ketahanan demo',
      'efek demo',
      'logging',
      'rencana cadangan',
      'backup demo',
      'fallback',
    ],
  },
  {
    key: '26',
    numericId: 26,
    floorId: 5,
    name: 'Komunikasi dan presentasi',
    scope: 'slide efektif, demo langsung, storytelling metrik, sesi tanya jawab',
    understandingSign: 'Bisa presentasi 10 menit dan menjawab 5 pertanyaan sulit',
    keywords: ['komunikasi', 'presentasi', 'slide', 'tanya jawab', 'pitching', 'storytelling'],
  },
  {
    key: '27',
    numericId: 27,
    floorId: 5,
    name: 'Manajemen proyek solo',
    scope: 'batas lingkup, anti scope creep, MVP, dokumentasi README & rencana satu halaman',
    understandingSign: 'Ada rencana satu halaman dengan batas lingkup sebelum mulai',
    keywords: [
      'manajemen proyek',
      'scope creep',
      'mvp',
      'batas lingkup',
      'dokumentasi',
      'readme',
      'timeline',
    ],
  },
  {
    key: '28',
    numericId: 28,
    floorId: 5,
    name: 'Keamanan, privasi, etika',
    scope: 'privasi data pengguna, anonimisasi, TLS/autentikasi IoT, etika AI & model card',
    understandingSign: 'Tiap proyek punya jawaban singkat soal data dan keamanan',
    keywords: [
      'keamanan',
      'privasi',
      'etika',
      'anonimisasi',
      'enkripsi',
      'tls',
      'broker mqtt',
      'bias etika',
      'model card',
    ],
  },
  // Floor 7: Optional DLC GenAI & Agents Wing (Topics 29..34)
  {
    key: '29',
    numericId: 29,
    floorId: 7,
    name: 'Tokenisasi, Embeddings & Pencarian Semantik',
    scope: 'tokenisasi subword (BPE), vector embeddings, cosine similarity, pencarian semantik',
    understandingSign:
      'Bisa menjelaskan perbedaan pencarian kata kunci vs pencarian semantik berbasis embedding',
    keywords: [
      'tokenisasi',
      'tokenizer',
      'bpe',
      'subword',
      'embedding',
      'embeddings',
      'cosine similarity',
      'pencarian semantik',
      'semantic search',
      'vector database',
    ],
    seedFormulas: [
      'cosine_similarity(a, b) = (a · b) ÷ (‖a‖ · ‖b‖)',
      'jarak makna dekat → cosine similarity mendekati 1; tidak terkait → mendekati 0',
    ],
    seedParagraphs: [
      'LLM tidak membaca huruf mentah, melainkan memecah teks menjadi potongan subword bernama token (misalnya lewat BPE). Bahasa Indonesia sering memakai lebih banyak token per kata dibanding bahasa Inggris.',
      'Embedding mengubah setiap token atau kalimat menjadi vektor angka sehingga teks bermakna mirip berada berdekatan di ruang vektor. Pencarian semantik membandingkan kedekatan vektor memakai cosine similarity.',
    ],
    seedCommonMistake:
      'Mengira 1 kata selalu sama dengan 1 token, atau memakai Euclidean distance tanpa normalisasi panjang teks.',
  },
  {
    key: '30',
    numericId: 30,
    floorId: 7,
    name: 'LLM Modern: Decoder-Only, Sampling & Alignment',
    scope:
      'next-token prediction, decoder-only LLM, temperature, top-k, top-p, pretraining, SFT, RLHF/DPO',
    understandingSign:
      'Bisa memilih temperature/top-p sesuai tugas dan menjelaskan alur Pretraining → SFT → RLHF/DPO',
    keywords: [
      'llm',
      'large language model',
      'decoder-only',
      'next-token',
      'sampling',
      'temperature',
      'top-k',
      'top-p',
      'nucleus',
      'alignment',
      'pretraining',
      'sft',
      'rlhf',
      'dpo',
    ],
    seedFormulas: [
      'p_i = exp(z_i / T) ÷ Σ exp(z_j / T) — Temperature T rendah = fokus/deterministik, T tinggi = lebih kreatif/acak',
      '3 Tahap Sekolah LLM: Pretraining (prediksi token berikutnya) → SFT (ikuti instruksi) → RLHF/DPO (selaras & aman)',
    ],
    seedParagraphs: [
      'LLM modern berarsitektur decoder-only yang memprediksi satu token berikutnya secara berulang dengan causal masking agar tidak mengintip masa depan.',
      'Parameter sampling seperti Temperature (T), Top-k, dan Top-p mengontrol keseimbangan antara jawaban faktual yang stabil (T rendah, misalnya 0,1–0,3) dan ide kreatif yang beragam (T sedang, misalnya 0,7–0,9).',
    ],
    seedCommonMistake:
      'Memakai temperature terlalu tinggi untuk tugas faktual/kode sehingga output mudah melantur atau salah sintaks.',
  },
  {
    key: '31',
    numericId: 31,
    floorId: 7,
    name: 'Prompt Engineering, Context Window, RAG & Anti-Halusinasi',
    scope:
      'structured prompting, few-shot, context window, chunking, RAG (Retrieval-Augmented Generation), grounding & anti-halusinasi',
    understandingSign:
      'Bisa merancang alur RAG sederhana dan mengurangi halusinasi LLM dengan grounding sumber',
    keywords: [
      'rag',
      'retrieval',
      'halusinasi',
      'hallucination',
      'prompt engineering',
      'few-shot',
      'context window',
      'chunking',
      'grounding',
      'anti-halusinasi',
    ],
    seedFormulas: [
      'Alur RAG: Query → Embedding → Ambil Top-K Chunk Relevan → Gabung ke Prompt → LLM menjawab berbasis konteks',
      'Total token request = token sistem + token konteks dokumen + token riwayat + token jawaban ≤ Context Window',
    ],
    seedParagraphs: [
      'Halusinasi terjadi ketika LLM menebak jawaban yang terdengar meyakinkan tanpa dukungan fakta. RAG (Retrieval-Augmented Generation) bekerja seperti ujian buka buku: mengambil potongan dokumen paling relevan terlebih dahulu lalu memasukkannya ke prompt sebagai referensi resmi.',
      'Kualitas RAG sangat ditentukan oleh ukuran chunking, ketepatan pencarian (retriever), dan instruksi tegas agar model menyatakan "tidak tahu" jika bukti tidak ditemukan di konteks.',
    ],
    seedCommonMistake:
      'Memasukkan seluruh dokumen raksasa tanpa chunking/retrieval sehingga melampaui context window atau menenggelamkan informasi penting.',
  },
  {
    key: '32',
    numericId: 32,
    floorId: 7,
    name: 'AI Agents (ReAct), Guardrails & MCP Tool Calling',
    scope:
      'pola ReAct (Thought-Action-Observation), function/tool calling JSON, MCP (Model Context Protocol), guardrail max-steps & validasi izin',
    understandingSign:
      'Bisa menyusun siklus ReAct agen dan memasang guardrail batas langkah serta validasi tool',
    keywords: [
      'agent',
      'ai agent',
      'agen',
      'react',
      'tool calling',
      'function calling',
      'mcp',
      'model context protocol',
      'guardrail',
      'max-steps',
      'orchestration',
    ],
    seedFormulas: [
      'Siklus ReAct: Thought (rencana) → Action (panggil tool JSON tervalidasi) → Observation (baca hasil) → ulangi hingga selesai atau capai max_steps',
    ],
    seedParagraphs: [
      'AI Agent menggabungkan penalaran LLM dengan kemampuan memanggil alat eksternal (kalkulator, pencarian, API, basis data) secara berulang lewat pola ReAct (Reason + Act).',
      'MCP (Model Context Protocol) menyediakan antarmuka standar agar agen bisa terhubung ke berbagai tool secara rapi. Guardrail wajib mencakup batas maksimum iterasi (max_steps), validasi skema JSON argumen, dan pembatasan izin aksi berbahaya.',
    ],
    seedCommonMistake:
      'Menjalankan loop agen tanpa batas max_steps atau mengeksekusi argumen tool dari LLM tanpa validasi skema dan izin.',
  },
  {
    key: '33',
    numericId: 33,
    floorId: 7,
    name: 'PEFT (LoRA/QLoRA), Diffusion & Multimodal Dasar',
    scope:
      'PEFT, LoRA (low-rank adapter W + A·B), QLoRA 4-bit, proses denoising Diffusion, model multimodal (CLIP/VLM)',
    understandingSign:
      'Bisa menjelaskan penghematan memori LoRA/QLoRA dan intuisi denoising pada model Diffusion',
    keywords: [
      'peft',
      'lora',
      'qlora',
      'adapter',
      'low-rank',
      'vram',
      'fine-tuning',
      'diffusion',
      'denoising',
      'multimodal',
      'clip',
      'vlm',
    ],
    seedFormulas: [
      'LoRA: W_efektif = W_beku + (α / r) · (A · B), dengan rank r ≪ d sehingga parameter latih sangat kecil',
      'Diffusion: proses maju menambah noise bertahap; model belajar memprediksi dan menyapu noise mundur (denoising)',
    ],
    seedParagraphs: [
      'Alih-alih memperbarui miliaran bobot LLM (full fine-tuning), LoRA membekukan bobot asli dan melatih dua matriks kecil ber-rank rendah (A dan B) seperti catatan tempel transparan. QLoRA menambahkan kuantisasi 4-bit pada bobot dasar agar muat di GPU ber-VRAM kecil.',
      'Model Diffusion menghasilkan gambar dengan belajar membalik proses penambahan noise secara bertahap, sementara model multimodal (CLIP/VLM) menyelaraskan ruang embedding gambar dan teks.',
    ],
    seedCommonMistake:
      'Mengira LoRA mengubah bobot dasar secara langsung saat pelatihan, atau menyetel rank r terlalu besar hingga menghilangkan efisiensi memorinya.',
  },
  {
    key: '34',
    numericId: 34,
    floorId: 7,
    name: 'Reinforcement Learning Dasar & Keamanan GenAI',
    scope:
      'agent, environment, state, action, reward, epsilon-greedy, discount factor gamma, Q-learning, OWASP LLM Security & pertahanan prompt injection',
    understandingSign:
      'Bisa menjelaskan trade-off eksplorasi-eksploitasi RL serta cara mencegah prompt injection',
    keywords: [
      'reinforcement learning',
      'rl',
      'q-learning',
      'reward',
      'policy',
      'epsilon-greedy',
      'discount factor',
      'gamma',
      'gridworld',
      'prompt injection',
      'owasp',
      'genai security',
      'jailbreak',
    ],
    seedFormulas: [
      'Q(s, a) ← Q(s, a) + α · [r + γ · max Q(s′, a′) − Q(s, a)]',
      'Pertahanan Prompt Injection: pisahkan instruksi sistem dari data tak tepercaya + validasi allowlist di sisi server',
    ],
    seedParagraphs: [
      'Dalam Reinforcement Learning (RL), agen belajar lewat coba-coba di lingkungan (environment) untuk memaksimalkan total reward jangka panjang. Parameter ε mengatur eksplorasi vs eksploitasi, sedangkan γ (0–1) mengatur seberapa penting reward masa depan.',
      'Pada aplikasi GenAI, prompt injection terjadi ketika teks pengguna atau dokumen eksternal mencoba membajak instruksi sistem. Solusinya adalah never trust client strings, lookup data otoritatif di sisi server, validasi skema ketat, dan batas izin minimum.',
    ],
    seedCommonMistake:
      'Menyisipkan input pengguna mentah langsung ke system prompt tanpa validasi atau menyetel γ = 0 sehingga agen hanya mengejar reward sesaat.',
  },
  // Floor 6: Master Tower Quests (m1..m7)
  {
    key: 'm1',
    numericId: null,
    floorId: 6,
    name: 'Perdalam teori',
    scope:
      'ML probabilistik, optimisasi, teori informasi, statistical learning theory, membaca aktif',
    understandingSign: 'Bisa menjelaskan konsep teori inti dari ingatan tanpa catatan',
    keywords: [
      'perdalam teori',
      'membaca aktif',
      'statistical learning',
      'teori informasi',
      'optimisasi',
      'menara master',
    ],
  },
  {
    key: 'm2',
    numericId: null,
    floorId: 6,
    name: 'Pakai kursus dan kanal yang sudah dikenal',
    scope:
      'kursus mendalam (Andrew Ng, fast.ai, CS229/CS231n/CS224n) dan kanal intuisi (StatQuest, 3Blue1Brown)',
    understandingSign: 'Menyelesaikan latihan kursus dan menerapkan minimal 3 hal ke proyek sendiri',
    keywords: ['kursus', 'fast.ai', 'cs229', 'cs231n', 'cs224n', 'statquest', '3blue1brown'],
  },
  {
    key: 'm3',
    numericId: null,
    floorId: 6,
    name: 'Baca dan replikasi paper klasik',
    scope: 'replikasi kode paper Adam, Dropout, ResNet, dan Attention Is All You Need',
    understandingSign:
      'Bisa mengimplementasikan ulang algoritma paper klasik dari kode dan melaporkan perbandingan jujur',
    keywords: [
      'paper',
      'replikasi paper',
      'attention is all you need',
      'vaswani',
      'paper resnet',
      'paper adam',
      'paper dropout',
    ],
  },
  {
    key: 'm4',
    numericId: null,
    floorId: 6,
    name: 'Bangun portofolio',
    scope:
      'minimal 3 proyek end-to-end (minimal 1 embedded/IoT), catatan keputusan teknis dan kegagalan',
    understandingSign:
      'Memiliki 3 repositori proyek end-to-end dengan dokumentasi keputusan dan analisis kegagalan',
    keywords: ['portofolio', 'portfolio', 'proyek portofolio', 'keputusan teknis'],
  },
  {
    key: 'm5',
    numericId: null,
    floorId: 6,
    name: 'Uji diri dengan tekanan nyata',
    scope: 'kompetisi Kaggle / lomba kampus dan kontribusi open source',
    understandingSign:
      'Pernah mengirim submission kompetisi dengan tenggat nyata dan kontribusi open source',
    keywords: ['kaggle', 'kompetisi', 'lomba', 'open source', 'kontribusi'],
  },
  {
    key: 'm6',
    numericId: null,
    floorId: 6,
    name: 'Pilih satu spesialisasi',
    scope:
      'Computer vision, NLP, Time series dan data sensor, Reinforcement learning, atau TinyML',
    understandingSign: 'Memiliki rencana proyek terarah pada satu bidang spesialisasi',
    keywords: ['spesialisasi', 'computer vision', 'nlp', 'jalur spesialis'],
  },
  {
    key: 'm7',
    numericId: null,
    floorId: 6,
    name: 'Ajarkan ke orang lain',
    scope:
      'teknik Feynman, blog teknis, video pendek, atau diskusi untuk menguji kedalaman pemahaman',
    understandingSign: 'Mampu mengajarkan konsep ML/DL kepada pemula dengan jelas dan jujur',
    keywords: ['ajarkan', 'feynman', 'blog teknis', 'mengajar'],
  },
];

function normalizeInlineSpace(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text, maxLen) {
  const clean = normalizeInlineSpace(text);
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\s]+$/, '')}…`;
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function buildCompactCurriculumPayload(dataDir = path.join(ROOT_DIR, 'src', 'data')) {
  const topicsByKey = new Map();
  for (const seed of TOPIC_SEEDS) {
    topicsByKey.set(seed.key, {
      key: seed.key,
      numericId: seed.numericId,
      floorId: seed.floorId,
      name: seed.name,
      scope: seed.scope,
      understandingSign: seed.understandingSign,
      keywords: [...seed.keywords],
      formulas: Array.isArray(seed.seedFormulas) ? [...seed.seedFormulas] : [],
      scrollSummary: Array.isArray(seed.seedParagraphs) && seed.seedParagraphs[0]
        ? truncateText(seed.seedParagraphs[0], 220)
        : '',
      commonMistake: seed.seedCommonMistake ? truncateText(seed.seedCommonMistake, 160) : null,
      dedupTerms: [],
      seenTerms: new Set(),
    });
  }

  const contentFiles = [
    path.join(dataDir, 'floor1.content.json'),
    path.join(dataDir, 'floor2.content.json'),
    path.join(dataDir, 'floor3.content.json'),
    path.join(dataDir, 'floor4.content.json'),
    path.join(dataDir, 'floor5.content.json'),
    path.join(dataDir, 'floor6.content.json'),
    path.join(dataDir, 'dlc.content.json'),
    path.join(dataDir, 'floor7.content.json'),
  ];

  for (const filePath of contentFiles) {
    const data = readJsonIfExists(filePath);
    if (!data) continue;

    if (Array.isArray(data.topics)) {
      for (const rawTopic of data.topics) {
        if (rawTopic.topicId === undefined || rawTopic.topicId === null) continue;
        const key = String(rawTopic.topicId).trim().toLowerCase();
        const target = topicsByKey.get(key);
        if (!target) continue;

        if (Array.isArray(rawTopic.spell?.formulas) && rawTopic.spell.formulas.length > 0) {
          const valid = rawTopic.spell.formulas
            .filter((f) => typeof f === 'string' && f.trim().length > 0)
            .map((f) => normalizeInlineSpace(f));
          if (valid.length > 0) {
            target.formulas = valid.slice(0, 4);
          }
        }
        if (Array.isArray(rawTopic.scroll?.paragraphs) && rawTopic.scroll.paragraphs.length > 0) {
          const firstPara = rawTopic.scroll.paragraphs.find(
            (p) => typeof p === 'string' && p.trim().length > 0
          );
          if (firstPara) {
            target.scrollSummary = truncateText(firstPara, 220);
          }
        }
        if (typeof rawTopic.scroll?.commonMistake === 'string' && rawTopic.scroll.commonMistake.trim()) {
          target.commonMistake = truncateText(rawTopic.scroll.commonMistake, 160);
        }
      }
    }

    if (Array.isArray(data.quests)) {
      for (const rawQuest of data.quests) {
        if (!rawQuest.id) continue;
        const key = String(rawQuest.id).trim().toLowerCase();
        const target = topicsByKey.get(key);
        if (!target) continue;

        if (typeof rawQuest.summary === 'string' && rawQuest.summary.trim()) {
          target.scrollSummary = truncateText(rawQuest.summary, 220);
        }
        if (Array.isArray(rawQuest.steps) && rawQuest.steps.length > 0 && target.formulas.length === 0) {
          const steps = rawQuest.steps
            .map((s) => (typeof s?.text === 'string' ? normalizeInlineSpace(s.text) : ''))
            .filter(Boolean);
          if (steps.length > 0) {
            target.formulas = steps.slice(0, 4);
          }
        }
      }
    }
  }

  const lessonFiles = [
    path.join(dataDir, 'lessons', 'floor1.lessons.json'),
    path.join(dataDir, 'lessons', 'floor2.lessons.json'),
    path.join(dataDir, 'lessons', 'floor3.lessons.json'),
    path.join(dataDir, 'lessons', 'floor4.lessons.json'),
    path.join(dataDir, 'lessons', 'floor5.lessons.json'),
    path.join(dataDir, 'lessons', 'floor6.lessons.json'),
    path.join(dataDir, 'lessons', 'dlc.lessons.json'),
    path.join(dataDir, 'lessons', 'floor7.lessons.json'),
  ];

  const seenChunkIds = new Set();
  const compactChunks = [];
  let codeBlockCount = 0;

  for (const filePath of lessonFiles) {
    const data = readJsonIfExists(filePath);
    if (!data) continue;

    const groups = [
      ...(Array.isArray(data.topics) ? data.topics : []),
      ...(Array.isArray(data.quests) ? data.quests : []),
    ];

    for (const group of groups) {
      const rawId = group.topicId ?? group.questId;
      if (rawId === undefined || rawId === null) continue;
      const topicKey = String(rawId).trim().toLowerCase();
      const topic = topicsByKey.get(topicKey);
      if (!topic || !Array.isArray(group.chunks)) continue;

      for (const rawChunk of group.chunks) {
        const chunkId = typeof rawChunk.chunkId === 'string' ? rawChunk.chunkId.trim() : '';
        if (!chunkId || seenChunkIds.has(chunkId)) continue;
        seenChunkIds.add(chunkId);

        const title =
          typeof rawChunk.title === 'string' && rawChunk.title.trim()
            ? normalizeInlineSpace(rawChunk.title)
            : chunkId;
        const goal =
          typeof rawChunk.goal === 'string' && rawChunk.goal.trim()
            ? truncateText(rawChunk.goal, 90)
            : '';

        const formula0 =
          Array.isArray(rawChunk.formula?.lines)
            ? rawChunk.formula.lines
                .filter((line) => typeof line === 'string' && line.trim().length > 0)
                .map((line) => normalizeInlineSpace(line))[0] ?? null
            : null;

        const codeBlockLines =
          rawChunk.visual?.type === 'codeBlock' && Array.isArray(rawChunk.visual.lines)
            ? rawChunk.visual.lines.filter((line) => typeof line === 'string')
            : [];
        if (codeBlockLines.length > 0) {
          codeBlockCount += 1;
        }

        if (!topic.commonMistake && typeof rawChunk.commonMistake === 'string' && rawChunk.commonMistake.trim()) {
          topic.commonMistake = truncateText(rawChunk.commonMistake, 160);
        }

        if (Array.isArray(rawChunk.terms) && topic.dedupTerms.length < 3) {
          for (const rawTerm of rawChunk.terms) {
            if (topic.dedupTerms.length >= 3) break;
            if (
              typeof rawTerm?.term !== 'string' ||
              !rawTerm.term.trim() ||
              typeof rawTerm?.plain !== 'string' ||
              !rawTerm.plain.trim()
            ) {
              continue;
            }
            const termText = normalizeInlineSpace(rawTerm.term);
            const normKey = termText.toLowerCase();
            if (topic.seenTerms.has(normKey)) continue;
            topic.seenTerms.add(normKey);
            topic.dedupTerms.push([termText, truncateText(rawTerm.plain, 100)]);
          }
        }

        compactChunks.push([chunkId, topicKey, title, goal, formula0, codeBlockLines]);
      }
    }
  }

  const compactFloors = FLOOR_SEEDS.map((f) => [
    f.id,
    f.phaseTitle,
    f.shortTitle,
    f.bossName,
    f.isOptional ? 1 : 0,
  ]);

  const compactTopics = TOPIC_SEEDS.map((seed) => {
    const t = topicsByKey.get(seed.key);
    return [
      t.key,
      t.numericId,
      t.floorId,
      t.name,
      t.scope,
      t.understandingSign,
      t.keywords,
      t.formulas.slice(0, 4),
      t.scrollSummary,
      t.commonMistake,
      t.dedupTerms.slice(0, 3),
    ];
  });

  return {
    payload: {
      v: 1,
      f: compactFloors,
      t: compactTopics,
      c: compactChunks,
    },
    stats: {
      floors: compactFloors.length,
      topics: compactTopics.length,
      chunks: compactChunks.length,
      codeBlocks: codeBlockCount,
    },
  };
}

export function formatGeneratedModuleSource(payload) {
  return (
    '// AUTO-GENERATED by scripts/build-curriculum-index.mjs — DO NOT EDIT MANUALLY.\n' +
    '// Regenerate with: npm run build:index\n' +
    `export const COMPACT_CURRICULUM_INDEX = ${JSON.stringify(payload)};\n`
  );
}

export function formatGeneratedTypesSource() {
  return `// AUTO-GENERATED by scripts/build-curriculum-index.mjs — DO NOT EDIT MANUALLY.
// Regenerate with: npm run build:index

export type CompactFloorTuple = readonly [
  id: number,
  phaseTitle: string,
  shortTitle: string,
  bossName: string,
  isOptional: 0 | 1,
];

export type CompactTermTuple = readonly [term: string, plain: string];

export type CompactTopicTuple = readonly [
  key: string,
  numericId: number | null,
  floorId: number,
  name: string,
  scope: string,
  understandingSign: string,
  keywords: readonly string[],
  formulas: readonly string[],
  scrollSummary: string,
  commonMistake: string | null,
  dedupTerms: readonly CompactTermTuple[],
];

export type CompactChunkTuple = readonly [
  chunkId: string,
  topicKey: string,
  title: string,
  goal: string,
  formula0: string | null,
  codeBlockLines: readonly string[],
];

export interface CompactCurriculumIndexData {
  readonly v: 1;
  readonly f: readonly CompactFloorTuple[];
  readonly t: readonly CompactTopicTuple[];
  readonly c: readonly CompactChunkTuple[];
}

export declare const COMPACT_CURRICULUM_INDEX: CompactCurriculumIndexData;
`;
}

export function writeCurriculumIndexArtifacts(
  dataDir = path.join(ROOT_DIR, 'src', 'data'),
  outDir = path.join(ROOT_DIR, 'src', 'server')
) {
  const { payload, stats } = buildCompactCurriculumPayload(dataDir);
  const mjsSource = formatGeneratedModuleSource(payload);
  const dtsSource = formatGeneratedTypesSource();

  fs.mkdirSync(outDir, { recursive: true });
  const mjsPath = path.join(outDir, 'curriculumIndex.generated.mjs');
  const dtsPath = path.join(outDir, 'curriculumIndex.generated.d.mts');

  fs.writeFileSync(mjsPath, mjsSource, 'utf8');
  fs.writeFileSync(dtsPath, dtsSource, 'utf8');

  const rawBytes = Buffer.byteLength(mjsSource, 'utf8');
  const gzipBytes = zlib.gzipSync(Buffer.from(mjsSource, 'utf8'), { level: 9 }).length;

  return {
    mjsPath,
    dtsPath,
    rawBytes,
    gzipBytes,
    stats,
  };
}

function isDirectExecution() {
  if (typeof process.argv[1] !== 'string' || !process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

if (isDirectExecution()) {
  const result = writeCurriculumIndexArtifacts();
  console.log(
    `[build:index] Generated ${path.relative(ROOT_DIR, result.mjsPath)} ` +
      `(${result.stats.floors} floors, ${result.stats.topics} topics, ${result.stats.chunks} chunks, ` +
      `${result.stats.codeBlocks} codeBlocks) — ` +
      `${result.rawBytes.toLocaleString('en-US')} B raw (${(result.rawBytes / 1024).toFixed(1)} KiB) / ` +
      `${result.gzipBytes.toLocaleString('en-US')} B gzip (${(result.gzipBytes / 1024).toFixed(1)} KiB)`
  );
}
