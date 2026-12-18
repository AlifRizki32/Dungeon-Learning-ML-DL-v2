import {
  ALL_FLOORS_WITH_DLC,
  ALL_TOPICS_WITH_DLC,
  FLOORS,
  TOWER_FLOOR,
  getFloorById,
  getTopicById,
  type FloorItem,
  type TopicItem,
  type TowerQuestItem,
} from '../../data/roadmap';
import { ensureFloorLoaded, type AnyFloorContentFile } from '../../game/contentLoader';
import type {
  CodeBlockVisual,
  FloorLessonsFile,
  LessonChunk,
  LessonTerm,
} from '../../game/lessonEngine';
import type {
  Floor1TopicContent,
  Floor6ContentFile,
  Floor6Quest,
  FloorContentFile,
} from '../../game/spellbookEngine';
import type { LearningContext, MentorChatResponse } from './chatService';

const STOPWORDS = new Set([
  'apa', 'itu', 'yang', 'dan', 'atau', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada',
  'adalah', 'cara', 'bagaimana', 'jelaskan', 'tolong', 'buatkan', 'berikan', 'contoh',
  'tentang', 'saya', 'aku', 'kamu', 'kita', 'ini', 'bisa', 'agar', 'supaya', 'dalam',
  'tidak', 'jangan', 'ya', 'dong', 'kak', 'mentor', 'soal', 'nomor', 'jawaban', 'kasih',
  'the', 'is', 'in', 'of', 'to', 'for', 'how', 'what', 'why', 'a', 'an',
]);

// Compact authoritative keyword index per topic key ('1'..'34' and 'm1'..'m7')
const TOPIC_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  '1': ['pecahan', 'persen', 'fungsi', 'grafik', 'garis lurus', 'kemiringan', 'eksponensial', 'logaritma', 'ln', 'log2', 'matematika dasar'],
  '2': ['probabilitas', 'peluang', 'rata-rata', 'mean', 'median', 'varians', 'standar deviasi', 'outlier', 'bayes', 'teorema bayes', 'bersyarat'],
  '3': ['distribusi normal', 'binomial', 'uji hipotesis', 'hipotesis', 'p-value', 'pvalue', 'confidence interval', 'korelasi', 'regresi sederhana', 'signifikansi', 'a/b test'],
  '4': ['aljabar linear', 'vektor', 'matriks', 'perkalian matriks', 'dot product', 'eigenvalue', 'eigenvector', 'svd', 'dekomposisi'],
  '5': ['kalkulus', 'turunan', 'turunan parsial', 'gradien', 'gradient', 'aturan rantai', 'chain rule', 'gradient descent', 'learning rate'],
  '6': ['python dasar', 'python untuk data', 'numpy', 'pandas', 'dataframe', 'matplotlib', 'histogram', 'scatter', 'groupby', 'isna', 'slicing'],
  '7': ['data leakage', 'kebocoran data', 'train test split', 'train/val/test', 'preprocessing', 'normalisasi', 'standarisasi', 'min-max', 'z-score', 'feature engineering', 'scaling'],
  '8': ['regresi linear', 'regresi logistik', 'logistic regression', 'linear regression', 'mse', 'log loss', 'log-loss', 'sigmoid', 'softmax', 'cross-entropy', 'koefisien'],
  '9': ['evaluasi', 'confusion matrix', 'precision', 'recall', 'f1', 'roc', 'roc-auc', 'pr-auc', 'cross-validation', 'overfitting', 'underfitting', 'bias-variance', 'mae', 'rmse', 'r2', 'regularisasi', 'l1', 'l2', 'lasso', 'ridge', 'early stopping'],
  '10': ['decision tree', 'pohon keputusan', 'gini', 'entropi', 'information gain', 'random forest', 'gradient boosting', 'xgboost', 'svm', 'support vector', 'margin', 'kernel trick', 'knn', 'k-nn'],
  '11': ['unsupervised', 'clustering', 'klaster', 'k-means', 'kmeans', 'centroid', 'pca', 'reduksi dimensi', 'principal component'],
  '12': ['neural network', 'jaringan saraf', 'neuron', 'mlp', 'perceptron', 'aktivasi', 'relu', 'backpropagation', 'backprop', 'sgd', 'adam', 'optimizer', 'mini-batch', 'epoch', 'inisialisasi bobot'],
  '13': ['pytorch', 'torch', 'tensor', 'autograd', 'zero_grad', 'backward', 'optimizer.step', 'nn.module', 'nn.linear', 'dataloader', 'model.eval', 'no_grad', 'state_dict', 'crossentropyloss'],
  '14': ['cnn', 'konvolusi', 'convolutional', 'conv2d', 'kernel', 'filter', 'stride', 'padding', 'pooling', 'max pooling', 'transfer learning', 'fine-tune', 'klasifikasi gambar', 'augmentasi', 'data augmentation', 'resnet', 'skip connection'],
  '15': ['rnn', 'lstm', 'gru', 'recurrent', 'hidden state', 'gerbang lupa', 'forget gate', 'time series', 'urutan', 'sequence', 'window', 'vanishing gradient'],
  '16': ['transformer', 'attention', 'self-attention', 'multi-head', 'query', 'key', 'value', 'positional encoding', 'causal mask', 'causal masking', 'layernorm', 'encoder', 'decoder'],
  '17': ['dropout', 'batch norm', 'batchnorm', 'hyperparameter', 'learning rate schedule', 'cosine', 'warmup', 'adamw', 'weight decay', 'gradient clipping', 'exploding gradient', 'debugging training'],
  '18': ['mlops', 'deployment', 'deploy', 'serving', 'docker', 'container', 'monitoring', 'data drift', 'concept drift', 'latensi', 'latency', 'throughput', 'mlflow', 'model registry'],
  '19': ['edge ai', 'tinyml', 'kuantisasi', 'quantization', 'int8', 'fp32', 'pruning', 'tflite', 'tensorflow lite', 'litert', 'mikrokontroler', 'microcontroller', 'ram', 'flash'],
  '20': ['end-to-end', 'latency budget', 'anggaran latensi', 'bottleneck', 'real-time', 'waktu nyata', 'integrasi sensor', 'aktuator'],
  '21': ['git', 'github', 'commit', 'branch', 'merge', 'pull request', 'gitignore', 'terminal', 'linux', 'unit test', 'testing', 'rest api', 'fastapi'],
  '22': ['data nyata', 'pelabelan', 'labeling', 'imbalanced', 'tidak seimbang', 'class weight', 'bobot kelas', 'data kotor', 'sensor macet', 'kualitas data'],
  '23': ['elektronika', 'firmware', 'esp32', 'adc', 'mqtt', 'qos', 'i2c', 'sda', 'scl', 'pull-up', 'kalibrasi', 'baterai', 'nyquist', 'sampling rate'],
  '24': ['baseline', 'error analysis', 'analisis kesalahan', 'reproduksibilitas', 'reproducibility', 'random seed', 'seed'],
  '25': ['debugging', 'ketahanan demo', 'efek demo', 'logging', 'rencana cadangan', 'backup demo', 'fallback'],
  '26': ['komunikasi', 'presentasi', 'slide', 'tanya jawab', 'pitching', 'storytelling'],
  '27': ['manajemen proyek', 'scope creep', 'mvp', 'batas lingkup', 'dokumentasi', 'readme', 'timeline'],
  '28': ['keamanan', 'privasi', 'etika', 'anonimisasi', 'enkripsi', 'tls', 'broker mqtt', 'bias etika', 'model card'],
  '29': ['tokenisasi', 'tokenizer', 'bpe', 'subword', 'embedding', 'embeddings', 'cosine similarity', 'pencarian semantik', 'semantic search', 'vector database'],
  '30': ['llm', 'large language model', 'decoder-only', 'next-token', 'sampling', 'temperature', 'top-k', 'top-p', 'nucleus', 'alignment', 'pretraining', 'sft', 'rlhf', 'dpo'],
  '31': ['rag', 'retrieval', 'halusinasi', 'hallucination', 'prompt engineering', 'few-shot', 'context window', 'chunking', 'grounding', 'anti-halusinasi'],
  '32': ['agent', 'ai agent', 'agen', 'react', 'tool calling', 'function calling', 'mcp', 'model context protocol', 'guardrail', 'max-steps', 'orchestration'],
  '33': ['peft', 'lora', 'qlora', 'adapter', 'low-rank', 'vram', 'fine-tuning', 'diffusion', 'denoising', 'multimodal', 'clip', 'vlm'],
  '34': ['reinforcement learning', 'rl', 'q-learning', 'reward', 'policy', 'epsilon-greedy', 'discount factor', 'gamma', 'gridworld', 'prompt injection', 'owasp', 'genai security', 'jailbreak'],
  m1: ['perdalam teori', 'membaca aktif', 'statistical learning', 'teori informasi', 'optimisasi', 'menara master'],
  m2: ['kursus', 'fast.ai', 'cs229', 'cs231n', 'cs224n', 'statquest', '3blue1brown'],
  m3: ['paper', 'replikasi paper', 'attention is all you need', 'vaswani', 'paper resnet', 'paper adam', 'paper dropout'],
  m4: ['portofolio', 'portfolio', 'proyek portofolio', 'keputusan teknis'],
  m5: ['kaggle', 'kompetisi', 'lomba', 'open source', 'kontribusi'],
  m6: ['spesialisasi', 'computer vision', 'nlp', 'jalur spesialis'],
  m7: ['ajarkan', 'feynman', 'blog teknis', 'mengajar'],
};

// Curated concise code snippets used only when a topic's loaded lesson chunks lack a `codeBlock` visual
const FALLBACK_TOPIC_CODE: Readonly<Record<string, { lang: string; code: string; caption: string }>> = {
  '8': {
    lang: 'python',
    caption: 'Kerangka Regresi Logistik (Sigmoid + Binary Log-Loss) dengan NumPy',
    code: [
      'import numpy as np',
      '',
      'def sigmoid(z):',
      '    return 1.0 / (1.0 + np.exp(-z))',
      '',
      'X = np.array([1.0, 2.0, -1.0, -2.0])',
      'y = np.array([1, 1, 0, 0])',
      'w, b, lr = 0.0, 0.0, 0.1',
      '',
      'for _ in range(100):',
      '    p = sigmoid(w * X + b)',
      '    w -= lr * np.mean((p - y) * X)',
      '    b -= lr * np.mean(p - y)',
      'print("Bobot w:", round(w, 3), "| Bias b:", round(b, 3))',
    ].join('\n'),
  },
  '12': {
    lang: 'python',
    caption: 'Forward Pass + Backpropagation 1 Neuron ReLU dengan NumPy',
    code: [
      'import numpy as np',
      '',
      'x = np.array([2.0, 4.0])',
      'w = np.array([0.5, -0.2])',
      'b, target = 0.1, 2.0',
      '',
      'z = np.dot(w, x) + b',
      'y_hat = max(0.0, z)              # ReLU',
      'loss = (y_hat - target) ** 2',
      'grad_z = 2 * (y_hat - target) * (1.0 if z > 0 else 0.0)',
      'w = w - 0.05 * (grad_z * x)',
      'print("z:", round(z, 3), "| loss:", round(loss, 4), "| w baru:", w.round(3))',
    ].join('\n'),
  },
  '14': {
    lang: 'python',
    caption: 'Lapisan Konvolusi (Conv2d) + MaxPool2d pada CNN dengan PyTorch',
    code: [
      'import torch',
      'import torch.nn as nn',
      '',
      'class MiniCNN(nn.Module):',
      '    def __init__(self, num_classes=4):',
      '        super().__init__()',
      '        self.conv = nn.Conv2d(3, 16, kernel_size=3, padding=1)',
      '        self.relu = nn.ReLU()',
      '        self.pool = nn.MaxPool2d(kernel_size=2, stride=2)',
      '        self.head = nn.Linear(16 * 16 * 16, num_classes)',
      '',
      '    def forward(self, x):',
      '        x = self.pool(self.relu(self.conv(x)))',
      '        return self.head(x.flatten(1))',
      '',
      'print(MiniCNN()(torch.randn(1, 3, 32, 32)).shape)  # torch.Size([1, 4])',
    ].join('\n'),
  },
  '15': {
    lang: 'python',
    caption: 'Memproses Data Urutan Sensor dengan LSTM di PyTorch',
    code: [
      'import torch',
      'import torch.nn as nn',
      '',
      'x_seq = torch.randn(4, 10, 3)  # batch=4, langkah=10, fitur=3',
      'lstm = nn.LSTM(input_size=3, hidden_size=16, batch_first=True)',
      'out, (h_last, c_last) = lstm(x_seq)',
      'print("Hidden state akhir:", h_last.shape)  # torch.Size([1, 4, 16])',
    ].join('\n'),
  },
  '16': {
    lang: 'python',
    caption: 'Scaled Dot-Product Self-Attention (Q, K, V) dengan NumPy',
    code: [
      'import numpy as np',
      '',
      'def softmax(x):',
      '    e = np.exp(x - np.max(x, axis=-1, keepdims=True))',
      '    return e / np.sum(e, axis=-1, keepdims=True)',
      '',
      'Q = np.array([[1.0, 0.0], [0.0, 1.0]])',
      'K = np.array([[1.0, 0.2], [0.1, 1.0]])',
      'V = np.array([[10.0, 0.0], [0.0, 20.0]])',
      'scores = (Q @ K.T) / np.sqrt(K.shape[-1])',
      'weights = softmax(scores)',
      'output = weights @ V',
      'print("Bobot attention:\\n", weights.round(3))',
    ].join('\n'),
  },
  '19': {
    lang: 'python',
    caption: 'Menghitung Penghematan Memori Kuantisasi FP32 ke INT8 (TinyML)',
    code: [
      'num_params = 80_000',
      'size_fp32_kb = (num_params * 4) / 1000  # 4 byte per bobot',
      'size_int8_kb = (num_params * 1) / 1000  # 1 byte per bobot',
      'print(f"FP32: {size_fp32_kb:.1f} KB -> INT8: {size_int8_kb:.1f} KB (hemat 4x)")',
    ].join('\n'),
  },
  '21': {
    lang: 'bash',
    caption: 'Alur Kerja Git Branch & Commit yang Rapi',
    code: [
      'git checkout -b feat/normalisasi-sensor',
      'echo ".env" >> .gitignore',
      'git add src/preprocess.py .gitignore',
      'git commit -m "Tambah normalisasi z-score untuk data sensor suhu"',
    ].join('\n'),
  },
  '29': {
    lang: 'python',
    caption: 'Menghitung Cosine Similarity untuk Pencarian Semantik Sederhana',
    code: [
      'import numpy as np',
      '',
      'def cosine_sim(a, b):',
      '    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))',
      '',
      'q = np.array([0.8, 0.6, 0.0])',
      'doc_relevan = np.array([0.75, 0.66, 0.05])',
      'doc_jauh = np.array([0.0, 0.1, 0.99])',
      'print("Relevan:", round(cosine_sim(q, doc_relevan), 3), "| Jauh:", round(cosine_sim(q, doc_jauh), 3))',
    ].join('\n'),
  },
  '31': {
    lang: 'python',
    caption: 'Kerangka Retrieval-Augmented Generation (RAG) Anti-Halusinasi',
    code: [
      'chunks = [',
      '    "Overfitting terjadi saat model menghafal data latih sehingga val loss naik.",',
      '    "Dropout mematikan sebagian neuron secara acak saat latihan untuk mencegah overfitting.",',
      ']',
      'query = "apa itu dropout"',
      'retrieved = [c for c in chunks if "dropout" in c.lower()]',
      'prompt = f"Jawab HANYA dari konteks berikut:\\n{retrieved}\\nPertanyaan: {query}"',
      'print(prompt)',
    ].join('\n'),
  },
};

interface CatalogEntry {
  key: string; // '1'..'34' or 'm1'..'m7'
  numericId: number | null;
  floorId: number;
  name: string;
  scope: string;
  understandingSign: string;
  nameNorm: string;
  scopeNorm: string;
  keywordsNorm: string[];
  topicItem?: TopicItem;
  towerQuest?: TowerQuestItem;
}

function normalizeSearchText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s^._/-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSearchTokens(text: string): string[] {
  const norm = normalizeSearchText(text);
  if (!norm) return [];
  return norm.split(' ').filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

function hasWholePhrase(paddedQuery: string, phraseNorm: string): boolean {
  if (!phraseNorm) return false;
  return paddedQuery.includes(` ${phraseNorm} `);
}

let cachedCatalog: CatalogEntry[] | null = null;

function getCatalog(): CatalogEntry[] {
  if (cachedCatalog) return cachedCatalog;

  const entries: CatalogEntry[] = [];

  for (const topic of ALL_TOPICS_WITH_DLC) {
    const key = String(topic.number);
    const kws = TOPIC_KEYWORDS[key] ?? [];
    entries.push({
      key,
      numericId: topic.number,
      floorId: topic.floorId,
      name: topic.name,
      scope: topic.scope,
      understandingSign: topic.understandingSign,
      nameNorm: normalizeSearchText(topic.name),
      scopeNorm: normalizeSearchText(topic.scope),
      keywordsNorm: kws.map(normalizeSearchText).filter(Boolean),
      topicItem: topic,
    });
  }

  for (const quest of TOWER_FLOOR.quests) {
    const kws = TOPIC_KEYWORDS[quest.id] ?? [];
    entries.push({
      key: quest.id,
      numericId: null,
      floorId: 6,
      name: quest.title,
      scope: quest.description,
      understandingSign: quest.description,
      nameNorm: normalizeSearchText(quest.title),
      scopeNorm: normalizeSearchText(quest.description),
      keywordsNorm: kws.map(normalizeSearchText).filter(Boolean),
      towerQuest: quest,
    });
  }

  cachedCatalog = entries;
  return entries;
}

function scoreCatalogEntry(
  paddedQuery: string,
  normalizedQuery: string,
  tokens: string[],
  entry: CatalogEntry
): number {
  let score = 0;

  if (entry.nameNorm.length >= 3 && hasWholePhrase(paddedQuery, entry.nameNorm)) {
    score += 18;
  }

  if (entry.numericId !== null) {
    const n = entry.numericId;
    if (
      hasWholePhrase(paddedQuery, `topik ${n}`) ||
      hasWholePhrase(paddedQuery, `topic ${n}`) ||
      hasWholePhrase(paddedQuery, `topik-${n}`) ||
      hasWholePhrase(paddedQuery, `topic-${n}`)
    ) {
      score += 16;
    }
  }

  for (const kwNorm of entry.keywordsNorm) {
    if (hasWholePhrase(paddedQuery, kwNorm)) {
      score += kwNorm.includes(' ') ? 14 : 10;
    } else if (kwNorm.length >= 4 && normalizedQuery.includes(kwNorm)) {
      score += 6;
    }
  }

  for (const tok of tokens) {
    if (tok.length >= 3 && entry.scopeNorm.includes(tok)) {
      score += 3;
    }
  }

  return score;
}

function getFloorLabel(floorId: number): string {
  if (floorId === 6) return TOWER_FLOOR.title;
  const floor = getFloorById(floorId);
  return floor ? floor.shortTitle || floor.phaseTitle : `Lantai ${floorId}`;
}

function isFloor6Content(
  floorId: number,
  content: AnyFloorContentFile | null
): content is Floor6ContentFile {
  return floorId === 6 && Boolean(content && 'quests' in content);
}

function isStandardFloorContent(
  floorId: number,
  content: AnyFloorContentFile | null
): content is FloorContentFile {
  return floorId !== 6 && Boolean(content && 'topics' in content);
}

function extractCodeBlockFromChunk(chunk: LessonChunk): { lang: string; code: string; caption: string } | null {
  const vis = chunk.visual;
  if (!vis || vis.type !== 'codeBlock') return null;
  const cb = vis as CodeBlockVisual;
  if (!Array.isArray(cb.lines) || cb.lines.length === 0) return null;
  const cleanedLines = cb.lines.filter((line): line is string => typeof line === 'string');
  if (cleanedLines.length === 0) return null;
  return {
    lang: typeof cb.language === 'string' && cb.language.trim() ? cb.language.trim().toLowerCase() : 'python',
    code: cleanedLines.join('\n'),
    caption: `Contoh Kode dari Materi: ${chunk.title}`,
  };
}

function selectBestChunkForQuery(
  chunks: LessonChunk[],
  paddedQuery: string,
  tokens: string[],
  activeChunkId: string | null
): { chunk: LessonChunk | null; matchedTerm: LessonTerm | null } {
  if (chunks.length === 0) return { chunk: null, matchedTerm: null };

  let bestChunk: LessonChunk | null = null;
  let bestScore = 0;
  let bestTerm: LessonTerm | null = null;

  for (const chunk of chunks) {
    let score = 0;
    let termHit: LessonTerm | null = null;

    if (Array.isArray(chunk.terms)) {
      for (const termEntry of chunk.terms) {
        const tNorm = normalizeSearchText(termEntry.term);
        if (tNorm.length >= 2 && hasWholePhrase(paddedQuery, tNorm)) {
          score += 9;
          if (!termHit) termHit = termEntry;
        }
      }
    }

    const titleNorm = normalizeSearchText(chunk.title);
    const goalNorm = normalizeSearchText(chunk.goal);
    const formulaNorm = normalizeSearchText((chunk.formula?.lines || []).join(' '));
    const codeLines =
      chunk.visual && chunk.visual.type === 'codeBlock' && Array.isArray((chunk.visual as CodeBlockVisual).lines)
        ? (chunk.visual as CodeBlockVisual).lines
        : [];
    const codeNorm = normalizeSearchText(codeLines.join(' '));

    for (const tok of tokens) {
      if (tok.length < 3) continue;
      if (titleNorm.includes(tok)) score += 5;
      if (goalNorm.includes(tok)) score += 2;
      if (formulaNorm.includes(tok)) score += 2;
      if (codeNorm.includes(tok)) score += 2;
    }

    if (score > bestScore) {
      bestScore = score;
      bestChunk = chunk;
      bestTerm = termHit;
    }
  }

  if (bestChunk && bestScore > 0) {
    return { chunk: bestChunk, matchedTerm: bestTerm };
  }

  if (activeChunkId) {
    const active = chunks.find((c) => c.chunkId === activeChunkId);
    if (active) return { chunk: active, matchedTerm: null };
  }

  return { chunk: chunks[0] ?? null, matchedTerm: null };
}

function getChunksForEntry(lessons: FloorLessonsFile | null, entry: CatalogEntry): LessonChunk[] {
  if (!lessons) return [];
  if (entry.floorId === 6) {
    const qEntry = lessons.quests?.find((q) => q.questId === entry.key);
    return qEntry?.chunks ?? [];
  }
  if (entry.numericId !== null) {
    const tEntry = lessons.topics?.find((t) => t.topicId === entry.numericId);
    return tEntry?.chunks ?? [];
  }
  return [];
}

function getTopicContentForEntry(
  floorId: number,
  content: AnyFloorContentFile | null,
  entry: CatalogEntry
): Floor1TopicContent | null {
  if (!isStandardFloorContent(floorId, content) || entry.numericId === null) return null;
  return content.topics.find((t) => t.topicId === entry.numericId) ?? null;
}

function getFloor6QuestForEntry(
  floorId: number,
  content: AnyFloorContentFile | null,
  entry: CatalogEntry
): Floor6Quest | null {
  if (!isFloor6Content(floorId, content)) return null;
  return content.quests.find((q) => q.id === entry.key) ?? null;
}

function buildSocraticBrowserReply(
  context: LearningContext,
  targetEntry: CatalogEntry | null,
  targetFloorId: number,
  content: AnyFloorContentFile | null,
  chunk: LessonChunk | null,
  topicContent: Floor1TopicContent | null
): string {
  const isBoss = Boolean(context.isBossChallenge);
  const floorItem: FloorItem | undefined = getFloorById(targetFloorId);
  const bossName = context.bossName || floorItem?.boss.name || 'Boss Lantai';

  const headerLabel = isBoss
    ? `Petunjuk Sokratik — Tantangan Boss: ${bossName}`
    : `Petunjuk Sokratik — Kuis Ruang: ${targetEntry ? targetEntry.name : context.topicName || 'Evaluasi Topik'}`;

  const formulas: string[] = [];
  if (chunk?.formula?.lines?.length) {
    formulas.push(...chunk.formula.lines);
  }
  if (topicContent?.spell?.formulas?.length) {
    for (const f of topicContent.spell.formulas) {
      if (!formulas.includes(f)) formulas.push(f);
    }
  }

  // In boss mode without a specific topic formula, gather key formulas from the single loaded floor
  if (isBoss && formulas.length === 0 && isStandardFloorContent(targetFloorId, content)) {
    for (const tc of content.topics.slice(0, 4)) {
      const topFormula = tc.spell?.formulas?.[0];
      const roadmapTopic = getTopicById(tc.topicId);
      if (topFormula) {
        formulas.push(roadmapTopic ? `${roadmapTopic.name}: ${topFormula}` : topFormula);
      }
    }
  }

  const lines: string[] = [
    `### ${headerLabel}`,
    `Mode **Sokratik Anti-Spoiler** aktif (*mode offline lokal browser*). Aku tidak akan langsung membocorkan huruf pilihan (A/B/C/D) atau angka jawaban akhirnya, tetapi kita bedah cara berpikirnya pelan-pelan:`,
    '',
  ];

  if (targetEntry) {
    lines.push(`**Fokus Materi**: **${targetEntry.name}** (${targetEntry.scope}).`);
  } else if (floorItem) {
    lines.push(`**Fokus Lantai**: **${floorItem.shortTitle}** (${floorItem.phaseTitle}).`);
  }

  if (formulas.length > 0) {
    lines.push('', '**Rumus / Aturan Kunci yang Perlu Dicek:**');
    for (const f of formulas.slice(0, 4)) {
      lines.push(`- \`${f}\``);
    }
  }

  const mistake = chunk?.commonMistake || topicContent?.scroll?.commonMistake || null;
  if (mistake) {
    lines.push('', `**Waspadai Jebakan Umum:** ${mistake}`);
  }

  lines.push(
    '',
    '**Langkah Berpikir Penuntun:**',
    '1. Tuliskan dulu nilai atau fakta yang **diketahui** dari soal dan apa yang sebenarnya **ditanyakan**.',
    '2. Pilih satu rumus atau aturan di atas yang menghubungkan variabel tersebut (periksa satuan, tanda positif/negatif, atau syarat seperti `padding`/`stride`/skala data).',
    '3. Eliminasi opsi yang jelas bertentangan dengan definisi konsep sebelum menghitung langkah terakhir.',
    '',
    'Coba tulis langkah hitungan atau dugaan awalmu di sini—aku bantu cek alur logikanya tanpa membocorkan kunci jawaban!'
  );

  return lines.join('\n');
}

function buildFloorOverviewReply(floorId: number): string {
  if (floorId === 6) {
    const questLines = TOWER_FLOOR.quests.map(
      (q) => `- **Quest ${q.id.toUpperCase()} — ${q.title}**: ${q.description}`
    );
    return [
      `### Panduan Kurikulum (Mode Offline Lokal Browser): ${TOWER_FLOOR.title}`,
      'Saat ini AI Mentor berjalan **langsung di browser** tanpa server backend. Berikut daftar 7 Quest resmi di **Menara Master**:',
      '',
      ...questLines,
      '',
      'Sebutkan topik atau istilah spesifik (misalnya *replikasi paper*, *CNN*, *PyTorch*, *Transformer*, *Teorema Bayes*, atau *RAG*) agar aku bisa menampilkan rumus, langkah, atau contoh kodenya!',
    ].join('\n');
  }

  const floor = getFloorById(floorId) || FLOORS[0];
  if (floor) {
    const topicLines = floor.topics.map(
      (t) => `- **#${t.number} ${t.name}**: ${t.scope}`
    );
    return [
      `### Panduan Kurikulum (Mode Offline Lokal Browser): ${floor.shortTitle}`,
      `Saat ini AI Mentor berjalan **langsung di browser** tanpa server backend. Berikut daftar materi resmi di **${floor.phaseTitle}**:`,
      '',
      ...topicLines,
      '',
      'Sebutkan nama topik atau istilah spesifik (misalnya *CNN*, *PyTorch*, *Transformer*, *Teorema Bayes*, *Overfitting*, *Git*, atau *RAG*) agar aku bisa menampilkan rumus, langkah, atau contoh kodenya!',
    ].join('\n');
  }

  const floorSummaries = ALL_FLOORS_WITH_DLC.map(
    (f) => `- **Lantai ${f.floorNumber} (${f.shortTitle})**: ${f.topics.map((t) => t.name).slice(0, 3).join(', ')}`
  );
  return [
    '### AI Dungeon Mentor (Mode Offline Lokal Browser)',
    'Saat ini AI Mentor berjalan langsung di browser memakai data kurikulum **Dungeon Belajar ML & DL**:',
    '',
    ...floorSummaries,
    '',
    'Ketik topik atau konsep yang ingin kamu pahami sekarang!',
  ].join('\n');
}

/**
 * Pure static zero-backend browser fallback mentor.
 * Lazy-loaded ONLY when `/api/chat` is unavailable (404/405/501, SPA HTML response, or network failure).
 * Loads ONLY the single relevant floor JSON on demand via `ensureFloorLoaded(targetFloorId)` and
 * strictly enforces Socratic anti-spoiler mode during Room Quizzes and Boss Challenges.
 */
export async function generateLocalBrowserMentorReply(
  message: string,
  context: LearningContext
): Promise<MentorChatResponse> {
  const socraticMode = Boolean(context.isInRoomQuiz || context.isBossChallenge);
  const catalog = getCatalog();

  const normalizedQuery = normalizeSearchText(message);
  const paddedQuery = ` ${normalizedQuery} `;
  const tokens = extractSearchTokens(message);

  // Score every topic/quest against the user's message
  let bestEntry: CatalogEntry | null = null;
  let bestScore = 0;
  for (const entry of catalog) {
    const score = scoreCatalogEntry(paddedQuery, normalizedQuery, tokens, entry);
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  // Locate active entry from current LearningContext
  let activeEntry: CatalogEntry | null = null;
  if (context.isTowerView && context.towerQuestId) {
    activeEntry = catalog.find((e) => e.key === context.towerQuestId) ?? null;
  } else if (context.topicNumber !== null) {
    activeEntry = catalog.find((e) => e.numericId === context.topicNumber) ?? null;
  }

  // Determine which single entry + single floor to load on demand:
  // - In Socratic mode (Room Quiz / Boss), prioritize active topic/floor unless user explicitly matched a strong topic.
  // - In normal mode, strong query match (score >= 10) jumps directly to the asked topic's floor.
  let targetEntry: CatalogEntry | null = null;
  if (socraticMode) {
    targetEntry = activeEntry ?? (bestScore >= 10 ? bestEntry : null);
  } else if (bestEntry && bestScore >= 10) {
    targetEntry = bestEntry;
  } else if (activeEntry) {
    targetEntry = activeEntry;
  } else if (bestEntry && bestScore >= 4) {
    targetEntry = bestEntry;
  }

  const targetFloorId =
    targetEntry?.floorId ??
    (context.floorNumber >= 1 && context.floorNumber <= 7 ? context.floorNumber : 1);

  // Load ONLY the 1 relevant floor JSON (content + lessons) on demand
  const { content, lessons } = await ensureFloorLoaded(targetFloorId);

  const chunks = targetEntry ? getChunksForEntry(lessons, targetEntry) : [];
  const preferActiveChunkId =
    targetEntry && activeEntry && targetEntry.key === activeEntry.key
      ? context.activeChunkId
      : null;
  const { chunk, matchedTerm } = selectBestChunkForQuery(
    chunks,
    paddedQuery,
    tokens,
    preferActiveChunkId
  );

  const topicContent = targetEntry
    ? getTopicContentForEntry(targetFloorId, content, targetEntry)
    : null;
  const floor6Quest = targetEntry
    ? getFloor6QuestForEntry(targetFloorId, content, targetEntry)
    : null;

  // Enforce Socratic Anti-Spoiler mode for BOTH Room Quiz and Boss Challenge
  if (socraticMode) {
    const reply = buildSocraticBrowserReply(
      context,
      targetEntry,
      targetFloorId,
      content,
      chunk,
      topicContent
    );
    return {
      reply,
      modelUsed: 'offline-browser',
      isFallback: true,
      fallbackReason: 'static_no_backend',
      socraticMode: true,
    };
  }

  if (!targetEntry) {
    return {
      reply: buildFloorOverviewReply(targetFloorId),
      modelUsed: 'offline-browser',
      isFallback: true,
      fallbackReason: 'static_no_backend',
      socraticMode: false,
    };
  }

  const q = message.toLowerCase();
  const wantsCode =
    /\b(python|kode|code|contoh kode|script|skrip|implementasi|coding|syntax|sintaks|perintah|command)\b/.test(
      q
    );
  const wantsFormulaOrConcept =
    /\b(rumus|formula|matematika|analogi|intuisi|apa itu|jelaskan|bedanya|perbedaan|definisi|arti)\b/.test(
      q
    );

  const topicBadge =
    targetEntry.numericId !== null
      ? `Topik #${targetEntry.numericId}`
      : `Quest ${targetEntry.key.toUpperCase()}`;
  const floorLabel = getFloorLabel(targetFloorId);

  const sections: string[] = [
    `### ${topicBadge}: ${targetEntry.name}${chunk ? ` — ${chunk.title}` : ''}`,
    `*Mode offline lokal browser (${floorLabel})*`,
    '',
  ];

  if (matchedTerm) {
    sections.push(`**Istilah Kunci — ${matchedTerm.term}:** ${matchedTerm.plain}`, '');
  }

  if (chunk?.goal) {
    sections.push(`**Target Pemahaman:** ${chunk.goal}`);
  } else {
    sections.push(`**Cakupan Materi:** ${targetEntry.scope}`);
    sections.push(`**Tanda Paham:** ${targetEntry.understandingSign}`);
  }

  // Extract real explanation from loaded lesson chunk steps, scroll paragraphs, or Floor 6 quest steps
  if (chunk && chunk.steps.length > 0 && !wantsCode) {
    sections.push('', '**Penjelasan Bertahap dari Kurikulum:**');
    for (const step of chunk.steps.slice(0, 4)) {
      if (step.text) sections.push(`- ${step.text}`);
    }
  } else if (topicContent?.scroll?.paragraphs?.length) {
    sections.push('', '**Inti Konsep:**');
    for (const para of topicContent.scroll.paragraphs.slice(0, 2)) {
      sections.push(`- ${para}`);
    }
  } else if (floor6Quest) {
    sections.push('', '**Panduan Quest Menara Master:**');
    if (floor6Quest.summary) sections.push(`- ${floor6Quest.summary}`);
    for (const step of floor6Quest.steps.slice(0, 3)) {
      if (step.text) sections.push(`- ${step.text}`);
    }
  }

  if (wantsFormulaOrConcept && chunk && chunk.terms.length > 0 && !matchedTerm) {
    sections.push('', '**Kamus Istilah Penting:**');
    for (const t of chunk.terms.slice(0, 3)) {
      sections.push(`- **${t.term}**: ${t.plain}`);
    }
  }

  const formulasToShow =
    chunk?.formula?.lines?.length
      ? chunk.formula.lines
      : topicContent?.spell?.formulas ?? [];
  if (formulasToShow.length > 0) {
    sections.push('', '**Rumus / Aturan Kunci:**');
    for (const line of formulasToShow.slice(0, 4)) {
      sections.push(`- \`${line}\``);
    }
    if (chunk?.formula?.readAloud) {
      sections.push(`- *Cara baca*: ${chunk.formula.readAloud}`);
    }
  }

  // Prefer real codeBlock visual from matched chunk or topic chunks, fallback to curated topic snippet
  let codeBlock = chunk ? extractCodeBlockFromChunk(chunk) : null;
  if (!codeBlock) {
    for (const c of chunks) {
      const found = extractCodeBlockFromChunk(c);
      if (found) {
        codeBlock = found;
        break;
      }
    }
  }
  const hasRealLessonCode = Boolean(codeBlock);
  if (!codeBlock) {
    codeBlock = FALLBACK_TOPIC_CODE[targetEntry.key] ?? null;
  }

  if (codeBlock && (wantsCode || hasRealLessonCode)) {
    sections.push(
      '',
      `**${codeBlock.caption}:**`,
      `\`\`\`${codeBlock.lang}`,
      codeBlock.code,
      '```'
    );
  } else if (topicContent?.scroll?.workedExample) {
    sections.push('', `**Contoh Hitungan / Kasus:** ${topicContent.scroll.workedExample}`);
  }

  const commonMistake = chunk?.commonMistake || topicContent?.scroll?.commonMistake || null;
  if (commonMistake) {
    sections.push('', `**Kesalahan Umum yang Perlu Dihindari:** ${commonMistake}`);
  }

  if (context.weakestTopicIds.length > 0) {
    const firstWeak = getTopicById(context.weakestTopicIds[0]);
    if (firstWeak && String(firstWeak.number) !== targetEntry.key) {
      sections.push(
        '',
        `*Saran Penguatan*: Saat siap, ulangi juga **Topik #${firstWeak.number} (${firstWeak.name})** di halaman Ulasan Harian.`
      );
    }
  }

  sections.push(
    '',
    `Mau membedah bagian spesifik lain dari **${targetEntry.name}** (rumus, analogi, atau contoh kode)? Tanyakan saja!`
  );

  return {
    reply: sections.join('\n'),
    modelUsed: 'offline-browser',
    isFallback: true,
    fallbackReason: 'static_no_backend',
    socraticMode: false,
  };
}
