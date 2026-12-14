// Canonical Department & Academic Data for P.A. College of Engineering (PACE) Mangaluru
// Sourced from pace.edu.in · Department of Computer Science & Engineering (Established 2000)
// Faculty-editable collections live in ./content/*.json (schema: shared/contentSchema.js).

import noticesJson from './content/notices.json' with { type: 'json' };
import eventsJson from './content/events.json' with { type: 'json' };
import timetablesJson from './content/timetables.json' with { type: 'json' };
import projectsJson from './content/projects.json' with { type: 'json' };
import guidesJson from './content/guides.json' with { type: 'json' };
import facultyJson from './content/faculty.json' with { type: 'json' };
import coursesJson from './content/courses.json' with { type: 'json' };
import collegeInfoJson from './content/collegeInfo.json' with { type: 'json' };

export const COLLEGE_INFO = collegeInfoJson;

export const FACULTY_MEMBERS = facultyJson;

export const LABORATORIES = [
  {
    id: 'lab-1',
    code: 'LAB-101',
    name: 'Artificial Intelligence & High Performance Computing Lab',
    purpose: 'Model training for deep neural networks, computer vision inference, and parallel CUDA computing.',
    hardware: 'Workstations with NVIDIA RTX 4080 GPUs, Intel Xeon W-series, 64GB DDR5 RAM, 10GbE LAN',
    capacity: '36 Workstations',
    inCharge: 'Dr. Sharmila Kumari M.',
    activeTools: ['PyTorch 2.5', 'TensorFlow', 'CUDA Toolkit 12', 'Ollama Local LLM', 'OpenCV']
  },
  {
    id: 'lab-2',
    code: 'LAB-204',
    name: 'Cyber Security & Network Forensics Range',
    purpose: 'Air-gapped ethical hacking, penetration testing, malware analysis sandbox, and defense drills.',
    hardware: 'Dual-NIC isolated network racks, hardware packet sniffers, managed Cisco Gigabit switches',
    capacity: '32 Workstations',
    inCharge: 'Prof. Mohammed Saifudeen',
    activeTools: ['Kali Linux Rolling', 'Wireshark', 'Burp Suite Pro', 'Ghidra', 'Metasploit', 'Snort IDS']
  },
  {
    id: 'lab-3',
    code: 'LAB-305',
    name: 'Cloud Computing & AWS Academy Studio',
    purpose: 'Distributed systems staging, containerized microservice deployments, and CI/CD pipelines.',
    hardware: 'Dedicated compute cluster, Kubernetes master/worker nodes, AWS Academy Cloud Lab accounts',
    capacity: '36 Workstations',
    inCharge: 'Prof. Habeeb Ur Rehman P.B.',
    activeTools: ['Docker Enterprise', 'Kubernetes (k3s/k8s)', 'Terraform', 'Prometheus', 'Grafana', 'GitLab CI']
  },
  {
    id: 'lab-4',
    code: 'LAB-105',
    name: 'GLUG PACE & Open Source Systems Lab',
    purpose: 'Kernel compilation, Unix systems programming, FOSS community projects, and low-level C/C++ development.',
    hardware: 'Custom Dell OptiPlex rigs running Debian & Arch Linux, serial TTL debug headers',
    capacity: '40 Workstations',
    inCharge: 'Prof. Mohammed Hafeez M.K.',
    activeTools: ['GCC/Clang Toolchain', 'QEMU/KVM', 'GDB Debugger', 'Neovim', 'Git', 'Linux 6.x Source']
  },
  {
    id: 'lab-5',
    code: 'LAB-210',
    name: 'IoT, Smart Sensors & Blockchain Lab (ICSB)',
    purpose: 'Embedded firmware debugging, LoRaWAN sensor networks, smart metering, and smart contract execution.',
    hardware: 'ESP32 development rigs, STM32 ARM Cortex-M4 boards, LoRa gateways, digital oscilloscopes',
    capacity: '30 Workstations',
    inCharge: 'Prof. Afeefa Nazneen N. Z.',
    activeTools: ['FreeRTOS', 'PlatformIO', 'Hardhat & Foundry', 'MQTT Broker', 'Logic Analyzers']
  },
  {
    id: 'lab-6',
    code: 'LAB-112',
    name: 'Database & Advanced Software Engineering Studio',
    purpose: 'Relational & distributed database design, ACID compliance tests, query profiling, and full-stack software architecture.',
    hardware: 'Intel Core i7 Workstations, dedicated PostgreSQL and Redis staging servers',
    capacity: '36 Workstations',
    inCharge: 'Prof. Anushree Raj',
    activeTools: ['PostgreSQL 16', 'MongoDB Enterprise', 'Redis', 'Node.js', 'React 19', 'Postman']
  }
];

export const COURSES_SYLLABI = coursesJson;

export const STUDENT_NOTICES = noticesJson;

export const STUDENT_QUICK_LINKS = [
  { label: 'VTU Exam Results Portal', sub: 'results.vtu.ac.in', url: 'https://results.vtu.ac.in/', tag: 'OFFICIAL' },
  { label: 'VTU Academic Circulars', sub: 'vtu.ac.in/en/category/circulars', url: 'https://vtu.ac.in/en/category/circulars/', tag: 'VTU' },
  { label: 'PACE Official Portal', sub: 'pace.edu.in · Notices & Admissions', url: 'https://pace.edu.in/', tag: 'CAMPUS' },
  { label: 'IEEE Xplore & Digital Library', sub: 'Research Papers & Citation Index', url: 'https://ieeexplore.ieee.org/', tag: 'RESEARCH' },
  { label: 'Course Notes & Lab Vault', sub: 'Semesters 1–8 View & Download', url: '#curriculum-section', tag: 'STUDY' },
  { label: 'Local AI Student Setup', sub: 'Offline LLMs on Any Laptop', url: '#local-ai-section', tag: 'AI TOOLKIT' }
];

export const LOCAL_AI_PROFILES = [
  {
    id: 'lite-cpu',
    tier: 'Tier 1 · Student Laptop (8 GB RAM, CPU Only)',
    vram: 'CPU / Integrated GPU',
    recommendedModels: {
      coding: { model: 'qwen2.5-coder:3b', size: '1.9 GB', speed: 'Fast on CPU', notes: 'Best lightweight C, Python, Java & SQL helper.' },
      rag: { model: 'llama3.2:3b', size: '2.0 GB', speed: 'Fast on CPU', notes: 'Great for summarizing VTU lecture notes offline.' },
      reasoning: { model: 'deepseek-r1:1.5b', size: '1.1 GB', speed: 'Very Fast', notes: 'Step-by-step math & algorithm trace walkthroughs.' }
    }
  },
  {
    id: 'mid-gpu',
    tier: 'Tier 2 · Gaming / MacBook (16 GB RAM or 6–8 GB VRAM)',
    vram: '6–8 GB VRAM / Apple Silicon',
    recommendedModels: {
      coding: { model: 'qwen2.5-coder:7b', size: '4.7 GB', speed: '40+ tok/s', notes: 'Near-GPT4 class code generation & debugging.' },
      rag: { model: 'gemma2:9b', size: '5.4 GB', speed: '30+ tok/s', notes: 'High accuracy Q&A across textbook PDFs.' },
      reasoning: { model: 'deepseek-r1:7b', size: '4.7 GB', speed: '35+ tok/s', notes: 'Deep reasoning for discrete math & OS problems.' }
    }
  },
  {
    id: 'lab-rtx',
    tier: 'Tier 3 · LAB-101 Workstation (32+ GB RAM / RTX 4080 16GB+)',
    vram: '16–24 GB VRAM',
    recommendedModels: {
      coding: { model: 'qwen2.5-coder:14b', size: '9.0 GB', speed: '65+ tok/s', notes: 'Full-repo architecture & multi-file refactoring.' },
      rag: { model: 'llama3.1:8b-instruct-fp16', size: '16 GB', speed: '55+ tok/s', notes: 'Uncompressed precision for research RAG.' },
      reasoning: { model: 'deepseek-r1:14b', size: '9.0 GB', speed: '50+ tok/s', notes: 'Research-grade proofs, compiler & security analysis.' }
    }
  }
];

export const STUDENT_PROJECTS = projectsJson;

export const GUIDES = guidesJson;

export const UPCOMING_EVENTS = eventsJson;

export const DEPARTMENT_MILESTONES = [
  {
    year: '2000',
    title: 'Department Foundation',
    phase: 'Institutional Inception',
    desc: 'Establishment of Computer Science & Engineering department under Visvesvaraya Technological University (VTU) Belagavi with initial 60 student intake.'
  },
  {
    year: '2006',
    title: 'High Performance Computing Lab',
    phase: 'Campus Infrastructure',
    desc: 'Inauguration of campus-wide gigabit fiber-optic backbone, dedicated Linux computer clusters, and founding of GLUG PACE open-source community.'
  },
  {
    year: '2012',
    title: 'NBA Tier-1 Accreditation',
    phase: 'Quality Milestone',
    desc: 'First National Board of Accreditation (NBA) Tier-1 accreditation recognizing outcome-based education pedagogy and research competency.'
  },
  {
    year: '2016',
    title: 'VTU Recognized Research Centre',
    phase: 'Doctoral Center',
    desc: 'Official sanctioning as a VTU Recognized Research Centre for Ph.D. and M.Sc. (Engg.) research scholars in advanced computer science domains.'
  },
  {
    year: '2019',
    title: 'ASCII & Centers of Excellence',
    phase: 'Student Chapters',
    desc: 'Consolidation of ASCII (Association of Computer Science Students Innovative Intellectuals), AWS Academy Studio, and Cisco Networking Academy.'
  },
  {
    year: '2022',
    title: 'Cyber Range & AI Lab Expansion',
    phase: 'Specialized Labs',
    desc: 'Launch of air-gapped Cyber Security & Forensics SOC Range, state-of-the-art GPU AI/ML research workstations, and NBA Re-Accreditation.'
  },
  {
    year: '2024',
    title: 'Autonomous Scheme & Smart Campus',
    phase: 'Academic Autonomy',
    desc: 'Modernization of curriculum under autonomous scheme, KSCST-sponsored student research deployments, and campus-wide IoT environmental monitors.'
  },
  {
    year: '2026',
    title: 'AICTE-IDEA & Next-Gen R&D Hub',
    phase: 'Vision 2026+',
    desc: 'Modernized multidisciplinary product visualization center, edge AI testbeds, and global alumni technical mentorship network.'
  }
];

export const SECTION_TIMETABLES = timetablesJson;
