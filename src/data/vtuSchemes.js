// VTU B.E. Computer Science & Engineering: courses that define each semester
// (core theory/integrated courses, plus projects or internships where a
// semester has few core courses). Labs and elective lists are left out.
//
// Sources (read 2026-12):
// - 2022 scheme: https://vtu.ac.in/pdf/2022_3to8/38csesch.pdf
//   ("Effective from the academic year 2023-24" for semesters 3-8)
// - 2025 scheme: VTU "B.E. in Computer Science and Engineering, Scheme of
//   Teaching and Examinations 2025" (V4), as hosted at
//   https://jyothyit.ac.in/wp-content/uploads/2026/06/B.E.-in-CSE-Scheme-2025.pdf
//   VTU's own all-branch file (V8, 13-05-2026) uses placeholder codes, so
//   re-check these against vtu.ac.in when the CSE file is published there.
//
// `kind` picks the 3D object and legend glyph:
//   math · algo · data · network · ai · security · hardware · terminal · project
// `screen` is the text shown on a terminal object.

export const VTU_SCHEMES = {
  2022: {
    id: '2022',
    name: 'VTU 2022 Scheme',
    semesters: {
      3: [
        { code: 'BCS301', title: 'Mathematics for Computer Science', type: 'PCC', kind: 'math' },
        { code: 'BCS302', title: 'Digital Design & Computer Organization', type: 'IPCC', kind: 'hardware' },
        { code: 'BCS303', title: 'Operating Systems', type: 'IPCC', kind: 'terminal', screen: ['$ ./fork', 'child 4021'] },
        { code: 'BCS304', title: 'Data Structures and Applications', type: 'PCC', kind: 'algo' }
      ],
      4: [
        { code: 'BCS401', title: 'Analysis & Design of Algorithms', type: 'PCC', kind: 'algo' },
        { code: 'BCS402', title: 'Microcontrollers', type: 'IPCC', kind: 'hardware' },
        { code: 'BCS403', title: 'Database Management Systems', type: 'IPCC', kind: 'data' }
      ],
      5: [
        { code: 'BCS501', title: 'Software Engineering & Project Management', type: 'PCC', kind: 'terminal', screen: ['$ git commit', '3 files +42'] },
        { code: 'BCS502', title: 'Computer Networks', type: 'IPCC', kind: 'network' },
        { code: 'BCS503', title: 'Theory of Computation', type: 'PCC', kind: 'math' },
        { code: 'BCS586', title: 'Mini Project', type: 'PROJ', kind: 'project' }
      ],
      6: [
        { code: 'BCS601', title: 'Cloud Computing (Open Stack / Google)', type: 'IPCC', kind: 'network' },
        { code: 'BCS602', title: 'Machine Learning', type: 'PCC', kind: 'ai' },
        { code: 'BCS685', title: 'Project Phase I', type: 'PROJ', kind: 'project' }
      ],
      7: [
        { code: 'BCS701', title: 'Internet of Things', type: 'IPCC', kind: 'hardware' },
        { code: 'BCS702', title: 'Parallel Computing', type: 'IPCC', kind: 'terminal', screen: ['#pragma omp', '8 threads'] },
        { code: 'BCS703', title: 'Cryptography & Network Security', type: 'PCC', kind: 'security' },
        { code: 'BCS786', title: 'Major Project Phase II', type: 'PROJ', kind: 'project' }
      ],
      8: [
        { code: 'BCS801x', title: 'Professional Elective (Online, NPTEL)', type: 'PEC', kind: 'terminal', screen: ['NPTEL', 'week 08'] },
        { code: 'BCS802x', title: 'Open Elective (Online, NPTEL)', type: 'OEC', kind: 'terminal', screen: ['NPTEL', 'week 12'] },
        { code: 'BCS803', title: 'Internship (Industry / Research)', type: 'INT', kind: 'project' }
      ]
    }
  },
  2025: {
    id: '2025',
    name: 'VTU 2025 Scheme',
    semesters: {
      3: [
        { code: '1BCS301', title: 'Probability, Distributions and Statistics', type: 'ASC', kind: 'math' },
        { code: '1BCS302', title: 'Object Oriented Programming with Java', type: 'IPCC', kind: 'terminal', screen: ['$ javac Main', 'Hello, PACE'] },
        { code: '1BCS303', title: 'Digital Design and Computer Organization', type: 'PCC', kind: 'hardware' },
        { code: '1BCS304', title: 'Operating Systems', type: 'PCC', kind: 'terminal', screen: ['$ ./fork', 'child 4021'] },
        { code: '1BCS305', title: 'Data Structures and Applications', type: 'PCC', kind: 'algo' }
      ],
      4: [
        { code: '1BCS401', title: 'Discrete Mathematics and Graph Theory', type: 'ASC', kind: 'math' },
        { code: '1BCS402', title: 'Database Management Systems', type: 'IPCC', kind: 'data' },
        { code: '1BCS403', title: 'Computer Networks', type: 'PCC', kind: 'network' },
        { code: '1BCS404', title: 'Design and Analysis of Algorithms', type: 'PCC', kind: 'algo' }
      ],
      5: [
        { code: '1BCS501', title: 'Software Engineering and Project Management', type: 'HSMC', kind: 'terminal', screen: ['$ git commit', '3 files +42'] },
        { code: '1BCS502', title: 'Machine Learning', type: 'IPCC', kind: 'ai' },
        { code: '1BCS503', title: 'Theory of Computation', type: 'PCC', kind: 'math' },
        { code: '1BCS504', title: 'Computer Vision', type: 'PCC', kind: 'ai' }
      ],
      6: [
        { code: '1BCS601', title: 'Advanced Java Programming', type: 'IPCC', kind: 'terminal', screen: ['GET /api', '200 OK'] },
        { code: '1BCS602', title: 'Cryptography and Network Security', type: 'PCC', kind: 'security' },
        { code: '1BCS603', title: 'High Performance Computing', type: 'PCC', kind: 'terminal', screen: ['$ mpirun -np 8', '8 ranks up'] },
        { code: '1BCS604', title: 'Internet of Things', type: 'PCC', kind: 'hardware' },
        { code: '1BCS608', title: 'Capstone Project Phase I', type: 'SDC', kind: 'project' }
      ],
      7: [
        { code: '1BCS701', title: 'Big Data Analytics', type: 'IPCC', kind: 'data' },
        { code: '1BXX702x', title: 'Professional Elective III', type: 'PEC', kind: 'terminal', screen: ['elective', 'III'] },
        { code: '1BXX703x', title: 'Professional Elective IV', type: 'PEC', kind: 'terminal', screen: ['elective', 'IV'] },
        { code: '1BCS705', title: 'Capstone Project Phase II', type: 'SDC', kind: 'project' }
      ],
      8: [
        { code: '1BXX801x', title: 'Professional Elective V (Online)', type: 'PEC', kind: 'terminal', screen: ['NPTEL', 'week 08'] },
        { code: '1BXX802x', title: 'Open Elective II (Online)', type: 'OEC', kind: 'terminal', screen: ['NPTEL', 'week 12'] },
        { code: '1BXX803x', title: 'Internship (two semesters)', type: 'SDC', kind: 'project' }
      ]
    }
  }
};

export const SCHEME_IDS = ['2022', '2025'];

// The same subject under both schemes: [2022 code, 2025 code]. Only pairs
// whose titles match in the two scheme documents are listed. Course notes and
// tutor material are filed under the 2022 code.
export const SAME_COURSE = [
  ['BCS302', '1BCS303'], // Digital Design & Computer Organization
  ['BCS303', '1BCS304'], // Operating Systems
  ['BCS304', '1BCS305'], // Data Structures and Applications
  ['BCS401', '1BCS404'], // Design & Analysis of Algorithms
  ['BCS403', '1BCS402'], // Database Management Systems
  ['BCS501', '1BCS501'], // Software Engineering & Project Management
  ['BCS502', '1BCS403'], // Computer Networks
  ['BCS503', '1BCS503'], // Theory of Computation
  ['BCS602', '1BCS502'], // Machine Learning
  ['BCS701', '1BCS604'], // Internet of Things
  ['BCS703', '1BCS602']  // Cryptography & Network Security
];

export function canonicalCode(code) {
  const upper = String(code || '').toUpperCase();
  const pair = SAME_COURSE.find(([, code2025]) => code2025 === upper);
  return pair ? pair[0] : code;
}

export function code2025For(code) {
  return SAME_COURSE.find(([code2022]) => code2022 === code)?.[1] || null;
}
