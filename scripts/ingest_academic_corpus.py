#!/usr/bin/env python3
"""
PACE CSE Academic Corpus Helpers (prototype)
Department of Computer Science & Engineering, P.A. College of Engineering (PACE)

Small helpers for preparing course material: a contextual header builder and a
simple function-level code chunker. Nothing here reads files, computes
embeddings or contacts a vector database; the public site searches
src/data/academicCorpus.js in the browser.
"""

import argparse
from typing import List, Dict, Any

def generate_context_header(metadata: Dict[str, Any]) -> str:
    """Build a short header naming the course and module, so a chunk keeps its context when read alone."""
    return (
        f"[PACE CSE ACADEMIC REPOSITORY | Scheme: {metadata.get('scheme', '2021 Autonomous')}]\n"
        f"Course: {metadata.get('courseCode', 'CSE')} - {metadata.get('courseTitle', '')}\n"
        f"Module: {metadata.get('module', 1)} | Source: {metadata.get('source', 'Department Syllabus')}\n"
        f"--------------------------------------------------------------------------------"
    )

def chunk_code_tree_sitter(source_code: str, language: str = "c") -> List[Dict[str, Any]]:
    """
    Naive function-level code chunking: keeps each brace-delimited function
    together instead of splitting at arbitrary token counts.
    """
    functions = []
    current_func = []
    in_function = False

    for line in source_code.splitlines():
        if ("void " in line or "int " in line or "def " in line) and "{" in line:
            in_function = True
            current_func = [line]
        elif in_function:
            current_func.append(line)
            if line.startswith("}"):
                functions.append("\n".join(current_func))
                current_func = []
                in_function = False

    if not functions:
        functions = [source_code]

    return [{"code_chunk": f, "token_est": len(f) // 4} for f in functions]

def main():
    argparse.ArgumentParser(description="Summarise the PACE CSE AI Tutor corpus sections").parse_args()

    print("=" * 70)
    print("PACE CSE DEPARTMENT · ACADEMIC CORPUS SUMMARY")
    print("=" * 70)

    # Summary of the corpus sections available to the in-site index.
    print("[1/4] Syllabus and reference-note chunks")
    print("[2/4] C / Python lab experiments")
    print("[3/4] VTU exam questions and answer keys")
    print("[4/4] Course materials from the department vault")

    print("\n[ok] Corpus summary ready. The public site uses the in-browser keyword index in src/data/academicCorpus.js.")
    print("[ok] This helper does not compute embeddings or contact a vector database.")

if __name__ == "__main__":
    main()
