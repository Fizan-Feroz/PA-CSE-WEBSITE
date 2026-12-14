// Runs inside the sandboxed worker (imported as raw text, see runners/index.js).
// No top-level URL imports and no relative imports so Node tests can import
// `instrument` and `runC` directly without touching the browser worker glue.
const CLANG_URL = 'https://cdn.jsdelivr.net/npm/@yowasp/clang@22.0.0-git20695-13/gen/bundle.js';
const WASI_URL = 'https://cdn.jsdelivr.net/npm/@bjorn3/browser_wasi_shim@0.4.2/dist/index.js';
const WTS_BASE = 'https://cdn.jsdelivr.net/npm/web-tree-sitter@0.27.3/';
const TSC_WASM_URL = 'https://cdn.jsdelivr.net/npm/tree-sitter-c@0.24.1/tree-sitter-c.wasm';

export const MAX_STEPS = 1000;
export const MAX_OUTPUT = 200000;
const MAX_VALUE_LEN = 80;
const MAX_ARRAY_PREVIEW = 12;
const MAX_2D_ROWS = 4;
const MAX_2D_COLS = 5;
const MAX_STRUCT_ARRAY = 4;

const PREAMBLE = [
  'struct _IO_FILE;int fflush(struct _IO_FILE*);',
  '__attribute__((import_module("t"),import_name("enter")))void __tw_enter(const char*);',
  '__attribute__((import_module("t"),import_name("leave")))void __tw_leave(void);',
  '__attribute__((import_module("t"),import_name("step")))void __tw_step(int);',
  '__attribute__((import_module("t"),import_name("var")))void __tw_var(const char*,const void*,unsigned int,int);',
  '__attribute__((import_module("t"),import_name("ptr")))void __tw_ptr(const char*,const void*,int);',
  '__attribute__((import_module("t"),import_name("arr")))void __tw_arr(const char*,const void*,unsigned int,unsigned int,int);',
  '__attribute__((import_module("t"),import_name("arr2")))void __tw_arr2(const char*,const void*,unsigned int,unsigned int,unsigned int,int);',
  '__attribute__((import_module("t"),import_name("st")))void __tw_st(const char*,const void*,unsigned int,unsigned int,const char*,const int*,int,int);',
  '__attribute__((import_module("t"),import_name("sarr")))void __tw_sarr(const char*,const void*,unsigned int,unsigned int,unsigned int,const char*,const int*,int);',
  'static inline void __t_step(int l){fflush(0);__tw_step(l);}',
  '\n#define __TK(x) _Generic((x),_Bool:1,char:2,signed char:3,unsigned char:4,short:5,unsigned short:6,int:7,unsigned int:8,long:9,unsigned long:10,long long:11,unsigned long long:12,float:13,double:14,char*:15,const char*:15,signed char*:15,const signed char*:15,unsigned char*:25,const unsigned char*:25,void*:16,const void*:16,int*:17,const int*:17,unsigned int*:18,const unsigned int*:18,long long*:19,const long long*:19,double*:20,const double*:20,float*:21,const float*:21,long*:22,const long*:22,unsigned long*:23,const unsigned long*:23,short*:24,const short*:24,_Bool*:26,const _Bool*:26,default:0)',
  '\n#line 1 "main.c"\n'
].join('');

const STORAGE_SPECIFIERS = new Set(['static', 'inline', 'extern', '_Noreturn', '__inline', '__inline__', 'typedef']);

function namedNonCommentChildren(node) {
  const out = [];
  for (let i = 0; i < node.namedChildCount; i += 1) {
    const child = node.namedChild(i);
    if (child.type !== 'comment') out.push(child);
  }
  return out;
}

function unwrapDeclarator(node) {
  let cur = node;
  if (cur?.type === 'init_declarator') cur = cur.childForFieldName('declarator');
  const chain = [];
  while (cur) {
    if (cur.type === 'identifier' || cur.type === 'field_identifier' || cur.type === 'type_identifier') {
      return { name: cur.text, chain, idNode: cur };
    }
    if (cur.type !== 'parenthesized_declarator') chain.push(cur);
    cur = cur.childForFieldName('declarator');
  }
  return { name: null, chain, idNode: null };
}

function classifyDeclarator(declNode, baseInfo, isParam) {
  const { name, chain } = unwrapDeclarator(declNode);
  if (!name) return null;
  // Walk innermost-to-outermost wrappers (chain was built outermost-to-innermost).
  const wrappers = [...chain].reverse();
  const inner = wrappers[0];
  if (inner?.type === 'function_declarator') {
    return { name, isFunctionDecl: true };
  }

  let pointerDepth = baseInfo.pointerDepth || 0;
  let arrayDims = baseInfo.arrayDims || 0;
  let elemPointerDepth = baseInfo.elemPointerDepth || 0;

  if (inner?.type === 'pointer_declarator') {
    let i = 0;
    while (i < wrappers.length && wrappers[i].type === 'pointer_declarator') {
      pointerDepth += 1;
      i += 1;
    }
    // A pointer to an array (`int (*p)[5]`) or pointer to function (`int (*fp)(int)`)
    // is still a single pointer variable, not an array variable.
    arrayDims = 0;
    elemPointerDepth = 0;
  } else if (inner?.type === 'array_declarator') {
    let i = 0;
    while (i < wrappers.length && wrappers[i].type === 'array_declarator') {
      arrayDims += 1;
      i += 1;
    }
    while (i < wrappers.length && wrappers[i].type === 'pointer_declarator') {
      elemPointerDepth += 1;
      i += 1;
    }
    if (isParam) {
      // Array parameters in C decay to pointers to their element type.
      pointerDepth += 1;
      arrayDims = 0;
      elemPointerDepth = baseInfo.pointerDepth || 0;
    }
  }

  const isStructBase = baseInfo.kind === 'struct';
  let kind = 'scalar';
  if (arrayDims > 0) {
    kind = 'array';
  } else if (pointerDepth > 0) {
    kind = isStructBase && pointerDepth === 1 ? 'struct_ptr' : 'pointer';
  } else if (isStructBase) {
    kind = 'struct';
  }

  return {
    name,
    isFunctionDecl: false,
    kind,
    dims: arrayDims,
    elemIsPtr: elemPointerDepth > 0 || (baseInfo.pointerDepth || 0) > 0,
    structName: isStructBase ? baseInfo.structName : null,
    fields: isStructBase ? baseInfo.fields : null,
    pointerDepth,
    arrayDims,
    elemPointerDepth
  };
}

function extractStructFields(bodyNode, structs, typedefs) {
  const fields = [];
  for (const fieldDecl of namedNonCommentChildren(bodyNode)) {
    if (fieldDecl.type !== 'field_declaration') continue;
    const children = namedNonCommentChildren(fieldDecl);
    if (children.some((c) => c.type === 'bitfield_clause')) continue;
    const baseInfo = resolveBaseType(fieldDecl.childForFieldName('type'), structs, typedefs);
    const declarators = fieldDecl.childrenForFieldName('declarator');
    for (const d of declarators) {
      const info = classifyDeclarator(d, baseInfo, false);
      if (!info || info.isFunctionDecl) continue;
      // Skip flexible array members (`int a[];`) because sizeof on them is invalid.
      const unwrapped = unwrapDeclarator(d);
      const innerArr = [...unwrapped.chain].reverse()[0];
      if (innerArr?.type === 'array_declarator' && !innerArr.childForFieldName('size')) continue;
      let role = 'v';
      if (info.kind === 'array') {
        if (info.dims !== 1 || info.structName) role = 's';
        else role = 'a';
      } else if (info.kind === 'pointer' || info.kind === 'struct_ptr') {
        role = 'p';
      } else if (info.kind === 'struct') {
        role = 's';
      }
      fields.push({ name: info.name, role });
    }
  }
  return fields;
}

function resolveBaseType(typeNode, structs, typedefs) {
  if (!typeNode) return { kind: 'scalar', pointerDepth: 0 };
  if (typeNode.type === 'struct_specifier') {
    const structName = typeNode.childForFieldName('name')?.text || null;
    const body = typeNode.childForFieldName('body');
    let fields = null;
    if (body) {
      fields = extractStructFields(body, structs, typedefs);
      if (structName) structs.set(structName, fields);
    } else if (structName) {
      fields = structs.get(structName) || null;
    }
    return { kind: 'struct', structName, fields, pointerDepth: 0 };
  }
  if (typeNode.type === 'type_identifier') {
    const td = typedefs.get(typeNode.text);
    if (td) return { ...td };
  }
  return { kind: 'scalar', pointerDepth: 0 };
}

function registerTypedef(node, structs, typedefs) {
  const baseInfo = resolveBaseType(node.childForFieldName('type'), structs, typedefs);
  const declarators = node.childrenForFieldName('declarator');
  for (const d of declarators) {
    const info = classifyDeclarator(d, baseInfo, false);
    if (!info || info.isFunctionDecl) continue;
    typedefs.set(info.name, {
      kind: info.structName || info.fields ? 'struct' : 'scalar',
      structName: info.structName,
      fields: info.fields,
      pointerDepth: info.pointerDepth,
      arrayDims: info.arrayDims,
      elemPointerDepth: info.elemPointerDepth
    });
  }
}

function extractDeclarationVars(declNode, structs, typedefs, isParam = false) {
  const children = namedNonCommentChildren(declNode);
  let isExtern = false;
  let isRegister = false;
  for (const c of children) {
    if (c.type === 'storage_class_specifier') {
      if (c.text === 'extern') isExtern = true;
      if (c.text === 'register') isRegister = true;
    }
  }
  const baseInfo = resolveBaseType(declNode.childForFieldName('type'), structs, typedefs);
  if (isExtern) return [];
  const declarators = declNode.childrenForFieldName('declarator');
  const vars = [];
  for (const d of declarators) {
    const info = classifyDeclarator(d, baseInfo, isParam);
    if (!info || info.isFunctionDecl) continue;
    if (isRegister) continue;
    vars.push(info);
  }
  return vars;
}

function extractFunctionMeta(fnNode) {
  let decl = fnNode.childForFieldName('declarator');
  let fnDecl = null;
  let isFnPtrReturn = false;
  while (decl) {
    if (decl.type === 'function_declarator') {
      const inner = decl.childForFieldName('declarator');
      if (inner?.type === 'parenthesized_declarator') isFnPtrReturn = true;
      fnDecl = decl;
      break;
    }
    decl = decl.childForFieldName('declarator');
  }
  if (!fnDecl) return null;

  let idNode = fnDecl.childForFieldName('declarator');
  while (idNode && idNode.type !== 'identifier') {
    idNode = idNode.childForFieldName('declarator') || idNode.namedChild(0);
  }
  const name = idNode?.text || 'anonymous';
  const paramsNode = fnDecl.childForFieldName('parameters');
  const typeNode = fnNode.childForFieldName('type');

  let returnType = 'int';
  if (isFnPtrReturn) {
    returnType = '__auto_type';
  } else if (idNode) {
    const beforeId = fnNode.text.slice(0, idNode.startIndex - fnNode.startIndex);
    // Strip storage class specifiers and inline struct bodies so the variable declaration
    // `__t_ret` has a clean, valid C type.
    let cleaned = beforeId;
    if (typeNode?.type === 'struct_specifier' && typeNode.childForFieldName('body')) {
      const sName = typeNode.childForFieldName('name')?.text;
      if (!sName) {
        returnType = '__auto_type';
        cleaned = '';
      } else {
        const body = typeNode.childForFieldName('body');
        const bodyStart = body.startIndex - fnNode.startIndex;
        const bodyEnd = body.endIndex - fnNode.startIndex;
        cleaned = beforeId.slice(0, bodyStart) + beforeId.slice(bodyEnd);
      }
    }
    if (cleaned) {
      const tokens = cleaned.trim().split(/\s+/).filter((t) => !STORAGE_SPECIFIERS.has(t));
      returnType = tokens.join(' ').trim() || 'int';
    }
  }

  return { name, paramsNode, returnType };
}

function buildStructMetaArgs(deref, fields) {
  if (!fields.length) return '"",(const int*)0,0';
  const desc = fields.map((f) => `${f.name}:${f.role}`).join(',');
  const meta = fields.map((f) => {
    const fieldExpr = `((__typeof__(${deref})*)0)->${f.name}`;
    const off = `(int)__builtin_offsetof(__typeof__(${deref}),${f.name})`;
    if (f.role === 'a') return `${off},-__TK(${fieldExpr}[0]),(int)sizeof(${fieldExpr})`;
    if (f.role === 's') return `${off},0,(int)sizeof(${fieldExpr})`;
    return `${off},__TK(${fieldExpr}),(int)sizeof(${fieldExpr})`;
  }).join(',');
  return `${JSON.stringify(desc)},(const int[]){${meta}},${fields.length}`;
}

function formatStructRecordCall(fnName, expr, deref, varName, fields, isPtr) {
  return `${fnName}(${JSON.stringify(varName)},(const void*)(${expr}),sizeof(${deref}),_Alignof(__typeof__(${deref})),${buildStructMetaArgs(deref, fields)},${isPtr});`;
}

function formatStructArrayCall(varName, fields) {
  const deref = `(${varName})[0]`;
  return `__tw_sarr(${JSON.stringify(varName)},(const void*)(${varName}),sizeof(${varName})/sizeof(${deref}),sizeof(${deref}),_Alignof(__typeof__(${deref})),${buildStructMetaArgs(deref, fields)});`;
}

function buildStepSnippet(line, scope, structs) {
  let code = '';
  for (const v of scope.values()) {
    const nameLit = JSON.stringify(v.name);
    if (v.kind === 'array') {
      const fields = v.structName ? (structs.get(v.structName) || v.fields) : v.fields;
      if (v.dims === 1 && !v.elemIsPtr && fields) {
        code += formatStructArrayCall(v.name, fields);
      } else if (v.dims === 1) {
        code += `__tw_arr(${nameLit},(const void*)(${v.name}),sizeof(${v.name}),sizeof((${v.name})[0]),__TK((${v.name})[0]));`;
      } else if (v.dims === 2 && !fields) {
        code += `__tw_arr2(${nameLit},(const void*)(${v.name}),sizeof(${v.name})/sizeof((${v.name})[0]),sizeof((${v.name})[0])/sizeof((${v.name})[0][0]),sizeof((${v.name})[0][0]),__TK((${v.name})[0][0]));`;
      } else {
        code += `__tw_ptr(${nameLit},(const void*)&(${v.name}),0);`;
      }
    } else if (v.kind === 'struct' || v.kind === 'struct_ptr') {
      const fields = (v.structName ? structs.get(v.structName) : null) || v.fields;
      const isPtr = v.kind === 'struct_ptr' ? 1 : 0;
      if (fields) {
        const addrExpr = isPtr ? v.name : `&(${v.name})`;
        const derefExpr = isPtr ? `*(${v.name})` : v.name;
        code += formatStructRecordCall('__tw_st', addrExpr, derefExpr, v.name, fields, isPtr);
      } else if (isPtr) {
        code += `__tw_ptr(${nameLit},(const void*)&(${v.name}),0);`;
      }
    } else if (v.kind === 'pointer') {
      code += `__tw_ptr(${nameLit},(const void*)&(${v.name}),__TK(${v.name}));`;
    } else {
      code += `__tw_var(${nameLit},(const void*)&(${v.name}),sizeof(${v.name}),__TK(${v.name}));`;
    }
  }
  code += `__t_step(${line});`;
  return code;
}

/**
 * Instruments student C source code using a `tree-sitter-c` parser so that
 * compiling and running it records line numbers, call stacks, and in-scope
 * scalar, array, pointer, and struct-field values.
 */
export function instrument(source, parser) {
  if (!parser) throw new Error('A tree-sitter C parser instance is required.');
  const tree = parser.parse(source);
  try {
    if (tree.rootNode.hasError) return source;

    const edits = [];
    const addEdit = (start, end, text) => {
      edits.push({ start, end, text, order: edits.length });
    };

    const structs = new Map();
    const typedefs = new Map();
    const globals = new Map();

    function instrumentFunctionBody(bodyNode, scope, fnStructs, fnTypedefs, fnMeta) {
      addEdit(bodyNode.startIndex + 1, bodyNode.startIndex + 1, `__tw_enter(${JSON.stringify(fnMeta.name)});`);
      visitCompound(bodyNode, scope, fnStructs, fnTypedefs, fnMeta);
      const children = namedNonCommentChildren(bodyNode);
      const last = children[children.length - 1];
      if (!last || last.type !== 'return_statement') {
        const endLine = (last ? last.endPosition.row : bodyNode.endPosition.row) + 1;
        // Record a final frame snapshot before leaving void/fallthrough functions.
        const endScope = computeBlockEndScope(bodyNode, scope, fnStructs, fnTypedefs);
        const stepCode = fnMeta.returnType === 'void' || fnMeta.name === 'main'
          ? buildStepSnippet(endLine, endScope, fnStructs)
          : '';
        addEdit(bodyNode.endIndex - 1, bodyNode.endIndex - 1, `${stepCode}__tw_leave();`);
      }
    }

    function computeBlockEndScope(compoundNode, outerScope, baseStructs, baseTypedefs) {
      const scope = new Map(outerScope);
      const localStructs = new Map(baseStructs);
      const localTypedefs = new Map(baseTypedefs);
      for (const stmt of namedNonCommentChildren(compoundNode)) {
        if (stmt.type === 'type_definition') registerTypedef(stmt, localStructs, localTypedefs);
        else if (stmt.type === 'struct_specifier') resolveBaseType(stmt, localStructs, localTypedefs);
        else if (stmt.type === 'declaration') {
          for (const v of extractDeclarationVars(stmt, localStructs, localTypedefs)) {
            scope.set(v.name, v);
          }
        }
      }
      return scope;
    }

    function visitCompound(compoundNode, outerScope, baseStructs, baseTypedefs, fnMeta) {
      const scope = new Map(outerScope);
      const localStructs = new Map(baseStructs);
      const localTypedefs = new Map(baseTypedefs);
      for (const stmt of namedNonCommentChildren(compoundNode)) {
        if (stmt.type === 'type_definition') {
          registerTypedef(stmt, localStructs, localTypedefs);
          continue;
        }
        if (stmt.type === 'struct_specifier') {
          resolveBaseType(stmt, localStructs, localTypedefs);
          continue;
        }
        if (stmt.type === 'union_specifier' || stmt.type === 'enum_specifier') {
          continue;
        }
        if (stmt.type === 'declaration') {
          const vars = extractDeclarationVars(stmt, localStructs, localTypedefs);
          if (vars.length > 0) {
            addEdit(stmt.startIndex, stmt.startIndex, buildStepSnippet(stmt.startPosition.row + 1, scope, localStructs));
            for (const v of vars) scope.set(v.name, v);
          }
          continue;
        }
        if (stmt.type.startsWith('preproc_')) continue;
        visitStatement(stmt, scope, localStructs, localTypedefs, fnMeta, false);
      }
    }

    function visitWrappedBody(bodyNode, scope, localStructs, localTypedefs, fnMeta, parentLine, skipSameLineJump) {
      if (!bodyNode) return;
      if (bodyNode.type === 'compound_statement') {
        visitCompound(bodyNode, scope, localStructs, localTypedefs, fnMeta);
        return;
      }
      if (bodyNode.type === 'empty_statement') {
        addEdit(bodyNode.startIndex, bodyNode.endIndex, `{${buildStepSnippet(bodyNode.startPosition.row + 1, scope, localStructs)}}`);
        return;
      }
      const stmtLine = bodyNode.startPosition.row + 1;
      const isSameLineJump =
        skipSameLineJump &&
        stmtLine === parentLine &&
        (bodyNode.type === 'return_statement' || bodyNode.type === 'break_statement' || bodyNode.type === 'continue_statement');

      if (bodyNode.type === 'return_statement') {
        visitReturn(bodyNode, scope, localStructs, fnMeta, isSameLineJump);
        return;
      }
      addEdit(bodyNode.startIndex, bodyNode.startIndex, '{');
      visitStatement(bodyNode, scope, localStructs, localTypedefs, fnMeta, isSameLineJump);
      addEdit(bodyNode.endIndex, bodyNode.endIndex, '}');
    }

    function visitReturn(stmt, scope, localStructs, fnMeta, skipStep) {
      const stepCode = skipStep ? '' : buildStepSnippet(stmt.startPosition.row + 1, scope, localStructs);
      const expr = namedNonCommentChildren(stmt)[0];
      if (!expr) {
        addEdit(stmt.startIndex, stmt.startIndex, `{${stepCode}__tw_leave();`);
        addEdit(stmt.endIndex, stmt.endIndex, '}');
        return;
      }
      if (fnMeta.returnType === 'void') {
        addEdit(stmt.startIndex, expr.startIndex, `{${stepCode}(void)(`);
        addEdit(expr.endIndex, stmt.endIndex, ');__tw_leave();return;}');
        return;
      }
      addEdit(stmt.startIndex, expr.startIndex, `{${stepCode}${fnMeta.returnType} __t_ret=(`);
      addEdit(expr.endIndex, expr.endIndex, ');__tw_leave();return __t_ret');
      addEdit(stmt.endIndex, stmt.endIndex, '}');
    }

    function visitStatement(stmt, scope, localStructs, localTypedefs, fnMeta, skipStep) {
      const line = stmt.startPosition.row + 1;
      if (stmt.type === 'compound_statement') {
        if (!skipStep) addEdit(stmt.startIndex, stmt.startIndex, buildStepSnippet(line, scope, localStructs));
        visitCompound(stmt, scope, localStructs, localTypedefs, fnMeta);
        return;
      }
      if (stmt.type === 'labeled_statement') {
        const inner = namedNonCommentChildren(stmt).find((c) => c.type !== 'statement_identifier');
        if (inner) {
          if (inner.type === 'declaration') {
            const vars = extractDeclarationVars(inner, localStructs, localTypedefs);
            if (vars.length > 0) {
              addEdit(inner.startIndex, inner.startIndex, buildStepSnippet(inner.startPosition.row + 1, scope, localStructs));
              for (const v of vars) scope.set(v.name, v);
            }
          } else {
            visitStatement(inner, scope, localStructs, localTypedefs, fnMeta, false);
          }
        }
        return;
      }
      if (stmt.type === 'return_statement') {
        visitReturn(stmt, scope, localStructs, fnMeta, skipStep);
        return;
      }
      if (!skipStep) {
        addEdit(stmt.startIndex, stmt.startIndex, buildStepSnippet(line, scope, localStructs));
      }
      if (stmt.type === 'if_statement') {
        const consequence = stmt.childForFieldName('consequence');
        visitWrappedBody(consequence, scope, localStructs, localTypedefs, fnMeta, line, true);
        const alt = stmt.childForFieldName('alternative');
        if (alt) {
          const altStmt = namedNonCommentChildren(alt)[0];
          if (altStmt) {
            if (altStmt.type === 'compound_statement') {
              visitCompound(altStmt, scope, localStructs, localTypedefs, fnMeta);
            } else {
              addEdit(altStmt.startIndex, altStmt.startIndex, '{');
              if (altStmt.type === 'return_statement') {
                visitReturn(altStmt, scope, localStructs, fnMeta, altStmt.startPosition.row + 1 === alt.startPosition.row + 1);
              } else {
                visitStatement(altStmt, scope, localStructs, localTypedefs, fnMeta, false);
              }
              addEdit(altStmt.endIndex, altStmt.endIndex, '}');
            }
          }
        }
      } else if (stmt.type === 'for_statement') {
        const forScope = new Map(scope);
        const forStructs = new Map(localStructs);
        const forTypedefs = new Map(localTypedefs);
        const init = stmt.childForFieldName('initializer');
        if (init?.type === 'declaration') {
          for (const v of extractDeclarationVars(init, forStructs, forTypedefs)) {
            forScope.set(v.name, v);
          }
        }
        visitWrappedBody(stmt.childForFieldName('body'), forScope, forStructs, forTypedefs, fnMeta, line, false);
      } else if (stmt.type === 'while_statement' || stmt.type === 'do_statement') {
        visitWrappedBody(stmt.childForFieldName('body'), scope, localStructs, localTypedefs, fnMeta, line, false);
      } else if (stmt.type === 'switch_statement') {
        const swBody = stmt.childForFieldName('body');
        if (swBody?.type === 'compound_statement') {
          const swScope = new Map(scope);
          const swStructs = new Map(localStructs);
          const swTypedefs = new Map(localTypedefs);
          for (const caseNode of namedNonCommentChildren(swBody)) {
            if (caseNode.type !== 'case_statement') continue;
            const valNode = caseNode.childForFieldName('value');
            for (const cStmt of namedNonCommentChildren(caseNode)) {
              if (valNode && cStmt.id === valNode.id) continue;
              if (cStmt.type === 'type_definition') {
                registerTypedef(cStmt, swStructs, swTypedefs);
              } else if (cStmt.type === 'struct_specifier') {
                resolveBaseType(cStmt, swStructs, swTypedefs);
              } else if (cStmt.type === 'union_specifier' || cStmt.type === 'enum_specifier') {
                continue;
              } else if (cStmt.type === 'declaration') {
                const vars = extractDeclarationVars(cStmt, swStructs, swTypedefs);
                if (vars.length > 0) {
                  addEdit(cStmt.startIndex, cStmt.startIndex, buildStepSnippet(cStmt.startPosition.row + 1, swScope, swStructs));
                  for (const v of vars) swScope.set(v.name, v);
                }
              } else {
                visitStatement(cStmt, swScope, swStructs, swTypedefs, fnMeta, false);
              }
            }
          }
        }
      }
    }

    for (const top of namedNonCommentChildren(tree.rootNode)) {
      if (top.type === 'type_definition') {
        registerTypedef(top, structs, typedefs);
      } else if (top.type === 'struct_specifier') {
        resolveBaseType(top, structs, typedefs);
      } else if (top.type === 'declaration') {
        for (const v of extractDeclarationVars(top, structs, typedefs)) {
          globals.set(v.name, v);
        }
      } else if (top.type === 'function_definition') {
        const meta = extractFunctionMeta(top);
        const body = top.childForFieldName('body');
        if (!meta || !body) continue;
        const fnScope = new Map(globals);
        const fnStructs = new Map(structs);
        const fnTypedefs = new Map(typedefs);
        if (meta.paramsNode) {
          for (const param of namedNonCommentChildren(meta.paramsNode)) {
            if (param.type === 'parameter_declaration') {
              for (const v of extractDeclarationVars(param, fnStructs, fnTypedefs, true)) {
                fnScope.set(v.name, v);
              }
            }
          }
        }
        instrumentFunctionBody(body, fnScope, fnStructs, fnTypedefs, meta);
      }
    }

    let result = source;
    edits
      .sort((a, b) => b.start - a.start || b.end - a.end || b.order - a.order)
      .forEach(({ start, end, text }) => {
        result = result.slice(0, start) + text + result.slice(end);
      });

    return PREAMBLE + result;
  } finally {
    tree.delete();
  }
}

const PTR_TARGETS = {
  17: { kind: 7, size: 4 },
  18: { kind: 8, size: 4 },
  19: { kind: 11, size: 8 },
  20: { kind: 14, size: 8 },
  21: { kind: 13, size: 4 },
  22: { kind: 9, size: 4 },
  23: { kind: 10, size: 4 },
  24: { kind: 5, size: 2 },
  25: { kind: 4, size: 1 },
  26: { kind: 1, size: 1 }
};

function clip(str) {
  return str.length <= MAX_VALUE_LEN ? str : `${str.slice(0, MAX_VALUE_LEN - 3)}...`;
}

function formatFloat(value, sig) {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'inf' : '-inf';
  if (Object.is(value, -0)) return '-0';
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toPrecision(sig)));
}

function formatChar(code) {
  if (code >= 32 && code <= 126) return `'${String.fromCharCode(code)}' (${code})`;
  if (code === 10) return "'\\n' (10)";
  if (code === 9) return "'\\t' (9)";
  if (code === 13) return "'\\r' (13)";
  return String(code);
}

function isPrintableByte(b) {
  return (b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13;
}

function readCString(bytes, ptr, maxLen = 40) {
  if (ptr < 4 || ptr >= bytes.byteLength) return null;
  const limit = Math.min(bytes.byteLength, ptr + maxLen);
  const chars = [];
  for (let i = ptr; i < limit; i += 1) {
    const b = bytes[i];
    if (b === 0) return new TextDecoder().decode(new Uint8Array(chars));
    if (!isPrintableByte(b)) return null;
    chars.push(b);
  }
  return `${new TextDecoder().decode(new Uint8Array(chars))}...`;
}

function readScalarAt(dv, bytes, addr, size, kind) {
  if (addr < 0 || addr + size > bytes.byteLength) return '?';
  switch (kind) {
    case 1: return bytes[addr] ? 'true' : 'false';
    case 2: return formatChar(dv.getInt8(addr));
    case 3: return String(dv.getInt8(addr));
    case 4: return String(bytes[addr]);
    case 5: return String(dv.getInt16(addr, true));
    case 6: return String(dv.getUint16(addr, true));
    case 7:
    case 9: return String(dv.getInt32(addr, true));
    case 8:
    case 10: return String(dv.getUint32(addr, true));
    case 11: return String(dv.getBigInt64(addr, true));
    case 12: return String(dv.getBigUint64(addr, true));
    case 13: return formatFloat(dv.getFloat32(addr, true), 6);
    case 14: return formatFloat(dv.getFloat64(addr, true), 10);
    default:
      if (size === 4) return formatPointerAt(dv, bytes, dv.getUint32(addr, true), kind);
      if (size === 8) return String(dv.getBigInt64(addr, true));
      if (size === 2) return String(dv.getInt16(addr, true));
      if (size === 1) return String(dv.getInt8(addr));
      return '?';
  }
}

function formatPointerAt(dv, bytes, ptrVal, kind) {
  const addr = ptrVal >>> 0;
  if (addr === 0) return 'NULL';
  const hex = `0x${addr.toString(16)}`;
  if (kind === 15) {
    const str = readCString(bytes, addr);
    return str !== null ? `${hex} -> ${JSON.stringify(str)}` : hex;
  }
  const target = PTR_TARGETS[kind];
  if (target) {
    const align = Math.min(target.size, 4);
    if (addr >= 4 && addr % align === 0 && addr + target.size <= bytes.byteLength) {
      const val = readScalarAt(dv, bytes, addr, target.size, target.kind);
      return `${hex} -> ${val}`;
    }
  }
  return hex;
}

function readArrayAt(dv, bytes, addr, count, elemSize, elemKind) {
  if (addr < 4 || elemSize <= 0 || count === 0) return count === 0 ? '[]' : '?';
  if (elemKind === 2 || elemKind === 3 || elemKind === 4) {
    const limit = Math.min(count, 64, Math.max(0, bytes.byteLength - addr));
    let nul = -1;
    let printable = true;
    for (let i = 0; i < limit; i += 1) {
      const b = bytes[addr + i];
      if (b === 0) { nul = i; break; }
      if (!isPrintableByte(b)) { printable = false; break; }
    }
    if (printable && (nul >= 0 || count > 64)) {
      const end = nul >= 0 ? nul : 61;
      const text = new TextDecoder().decode(bytes.subarray(addr, addr + end));
      return JSON.stringify(nul >= 0 ? text : `${text}...`);
    }
  }
  const shown = Math.min(count, MAX_ARRAY_PREVIEW);
  const items = [];
  for (let i = 0; i < shown; i += 1) {
    const itemAddr = addr + i * elemSize;
    if (itemAddr + elemSize > bytes.byteLength) break;
    if (elemKind === 15) {
      const p = dv.getUint32(itemAddr, true);
      if (p === 0) items.push('NULL');
      else {
        const s = readCString(bytes, p);
        items.push(s !== null ? JSON.stringify(s) : `0x${p.toString(16)}`);
      }
    } else if (elemKind >= 15) {
      const p = dv.getUint32(itemAddr, true);
      items.push(p === 0 ? 'NULL' : `0x${p.toString(16)}`);
    } else {
      items.push(readScalarAt(dv, bytes, itemAddr, elemSize, elemKind));
    }
  }
  if (count > shown) items.push(`... (${count})`);
  return `[${items.join(', ')}]`;
}

function elemSizeForKind(kind) {
  if (kind >= 1 && kind <= 4) return 1;
  if (kind === 5 || kind === 6) return 2;
  if (kind === 11 || kind === 12 || kind === 14) return 8;
  return 4;
}

function formatStructBody(dv, bytes, baseAddr, specs, metaPtr, count) {
  if (!count) return '{}';
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    const metaBase = metaPtr + i * 12;
    if (metaBase + 12 > bytes.byteLength) break;
    const offset = dv.getInt32(metaBase, true);
    const kind = dv.getInt32(metaBase + 4, true);
    const size = dv.getInt32(metaBase + 8, true);
    const { name, role } = specs[i] || { name: `f${i}`, role: 'v' };
    const fAddr = baseAddr + offset;
    let val;
    if (role === 'p') {
      const p = fAddr + 4 <= bytes.byteLength ? dv.getUint32(fAddr, true) : 0;
      if (p === 0) val = 'NULL';
      else if (kind === 15) {
        const s = readCString(bytes, p);
        val = s !== null ? JSON.stringify(s) : `0x${p.toString(16)}`;
      } else {
        val = `0x${p.toString(16)}`;
      }
    } else if (role === 'a' && kind < 0) {
      const ek = -kind;
      const es = elemSizeForKind(ek);
      val = readArrayAt(dv, bytes, fAddr, Math.floor(size / es), es, ek);
    } else if (role === 's') {
      val = '{...}';
    } else {
      val = readScalarAt(dv, bytes, fAddr, size, kind);
    }
    parts.push(`${name}: ${val}`);
  }
  return `{${parts.join(', ')}}`;
}

function createTraceHarness(getMemory, getStdoutLen) {
  const trace = [];
  const stack = [];
  let pendingLocals = {};
  let truncated = false;
  const stopSentinel = {};
  const dec = new TextDecoder();

  function view() {
    const buf = getMemory().buffer;
    return { dv: new DataView(buf), bytes: new Uint8Array(buf) };
  }

  function readStr(bytes, ptr) {
    if (!ptr || ptr >= bytes.byteLength) return '';
    let end = ptr;
    const max = Math.min(bytes.byteLength, ptr + 256);
    while (end < max && bytes[end] !== 0) end += 1;
    return dec.decode(bytes.subarray(ptr, end));
  }

  function parseSpecs(desc) {
    if (!desc) return [];
    return desc.split(',').map((item) => {
      const idx = item.lastIndexOf(':');
      return idx === -1 ? { name: item, role: 'v' } : { name: item.slice(0, idx), role: item.slice(idx + 1) };
    });
  }

  const imports = {
    enter(fnPtr) {
      const { bytes } = view();
      pendingLocals = {};
      stack.push({ fn: readStr(bytes, fnPtr >>> 0) || 'anonymous', locals: {} });
    },
    leave() {
      pendingLocals = {};
      if (stack.length > 0) stack.pop();
    },
    step(line) {
      if (trace.length >= MAX_STEPS) {
        truncated = true;
        throw stopSentinel;
      }
      if (stack.length > 0) stack[stack.length - 1].locals = pendingLocals;
      pendingLocals = {};
      const snapshot = stack.map((f) => ({ fn: f.fn, locals: { ...f.locals } }));
      trace.push({ line, stack: snapshot, out: getStdoutLen() });
    },
    var(namePtr, addrPtr, size, kind) {
      const { dv, bytes } = view();
      const name = readStr(bytes, namePtr >>> 0);
      const val = kind >= 15
        ? formatPointerAt(dv, bytes, dv.getUint32(addrPtr >>> 0, true), kind)
        : readScalarAt(dv, bytes, addrPtr >>> 0, size >>> 0, kind);
      pendingLocals[name] = clip(val);
    },
    ptr(namePtr, slotPtr, kind) {
      const { dv, bytes } = view();
      const name = readStr(bytes, namePtr >>> 0);
      const slot = slotPtr >>> 0;
      const ptrVal = slot + 4 <= bytes.byteLength ? dv.getUint32(slot, true) : 0;
      pendingLocals[name] = clip(formatPointerAt(dv, bytes, ptrVal, kind));
    },
    arr(namePtr, addrPtr, totalBytes, elemBytes, elemKind) {
      const { dv, bytes } = view();
      const name = readStr(bytes, namePtr >>> 0);
      const eb = elemBytes >>> 0;
      const count = eb > 0 ? Math.floor((totalBytes >>> 0) / eb) : 0;
      pendingLocals[name] = clip(readArrayAt(dv, bytes, addrPtr >>> 0, count, eb, elemKind));
    },
    arr2(namePtr, addrPtr, rows, cols, elemBytes, elemKind) {
      const { dv, bytes } = view();
      const name = readStr(bytes, namePtr >>> 0);
      const rCount = rows >>> 0;
      const cCount = cols >>> 0;
      const eb = elemBytes >>> 0;
      const base = addrPtr >>> 0;
      const rowStrs = [];
      const shownRows = Math.min(rCount, MAX_2D_ROWS);
      for (let r = 0; r < shownRows; r += 1) {
        const rowAddr = base + r * cCount * eb;
        if (elemKind === 2 || elemKind === 3 || elemKind === 4) {
          rowStrs.push(readArrayAt(dv, bytes, rowAddr, cCount, eb, elemKind));
        } else {
          const colsShown = Math.min(cCount, MAX_2D_COLS);
          const vals = [];
          for (let c = 0; c < colsShown; c += 1) {
            vals.push(readScalarAt(dv, bytes, rowAddr + c * eb, eb, elemKind));
          }
          if (cCount > colsShown) vals.push('...');
          rowStrs.push(`[${vals.join(', ')}]`);
        }
      }
      if (rCount > shownRows) rowStrs.push('...');
      pendingLocals[name] = clip(`[${rowStrs.join(', ')}]`);
    },
    st(namePtr, addrPtr, size, align, descPtr, metaPtr, count, isPtr) {
      const { dv, bytes } = view();
      const name = readStr(bytes, namePtr >>> 0);
      const addr = addrPtr >>> 0;
      if (isPtr && addr === 0) {
        pendingLocals[name] = 'NULL';
        return;
      }
      const sz = size >>> 0;
      const al = Math.max(1, align >>> 0);
      const valid = addr >= 4 && addr + sz <= bytes.byteLength && addr % al === 0;
      if (!valid) {
        pendingLocals[name] = `0x${addr.toString(16)}`;
        return;
      }
      const specs = parseSpecs(readStr(bytes, descPtr >>> 0));
      const body = formatStructBody(dv, bytes, addr, specs, metaPtr >>> 0, count);
      pendingLocals[name] = clip(isPtr ? `0x${addr.toString(16)} ${body}` : body);
    },
    sarr(namePtr, addrPtr, count, elemSize, align, descPtr, metaPtr, fieldCount) {
      const { dv, bytes } = view();
      const name = readStr(bytes, namePtr >>> 0);
      const base = addrPtr >>> 0;
      const total = count >>> 0;
      const es = elemSize >>> 0;
      const al = Math.max(1, align >>> 0);
      if (total === 0) {
        pendingLocals[name] = '[]';
        return;
      }
      if (base < 4 || base % al !== 0 || base + es > bytes.byteLength) {
        pendingLocals[name] = `0x${base.toString(16)}`;
        return;
      }
      const specs = parseSpecs(readStr(bytes, descPtr >>> 0));
      const shown = Math.min(total, MAX_STRUCT_ARRAY);
      const items = [];
      for (let i = 0; i < shown; i += 1) {
        const itemAddr = base + i * es;
        if (itemAddr + es > bytes.byteLength) break;
        items.push(formatStructBody(dv, bytes, itemAddr, specs, metaPtr >>> 0, fieldCount));
      }
      if (total > shown) items.push(`... (${total})`);
      pendingLocals[name] = clip(`[${items.join(', ')}]`);
    }
  };

  return {
    imports,
    trace,
    stopSentinel,
    isTruncated: () => truncated
  };
}

async function compileC(runClang, source) {
  let stderr = '';
  const dec = new TextDecoder();
  try {
    const files = await runClang(['clang', 'main.c', '-o', 'a.wasm'], { 'main.c': source }, {
      stderr(bytes) {
        if (bytes) stderr += dec.decode(bytes, { stream: true });
      },
      fetchProgress: () => {}
    });
    stderr += dec.decode();
    return { wasm: files['a.wasm'], error: '' };
  } catch (err) {
    stderr += dec.decode();
    return { wasm: null, error: stderr.trim() || String(err?.message || err) };
  }
}

/**
 * Compiles and runs student C code using `@yowasp/clang` and
 * `@bjorn3/browser_wasi_shim`, optionally instrumenting with tree-sitter-c.
 */
export async function runC({ source, stdin = '', tracing = false, runClang, wasiShim, parser }) {
  const text = String(source ?? '');
  let compiled;
  if (tracing && parser) {
    const instrumented = instrument(text, parser);
    compiled = await compileC(runClang, instrumented);
    if (!compiled.wasm && instrumented !== text) {
      // Re-run uninstrumented when compilation fails so the student sees clean diagnostics
      // without internal `__t_*` symbols if their own code had the compile error.
      const plain = await compileC(runClang, text);
      if (!plain.wasm) compiled = plain;
    }
  } else {
    compiled = await compileC(runClang, text);
  }

  if (!compiled.wasm) {
    return {
      stdout: '',
      error: compiled.error || 'Compilation failed.',
      exitCode: 1,
      truncated: false,
      trace: []
    };
  }

  const { WASI, File, OpenFile, ConsoleStdout, PreopenDirectory } = wasiShim;
  let stdout = '';
  let progStderr = '';
  let outputOverflow = false;
  const outDec = new TextDecoder('utf-8', { fatal: false });
  const errDec = new TextDecoder('utf-8', { fatal: false });

  let inst = null;
  const harness = createTraceHarness(() => inst.exports.memory, () => stdout.length);

  const appendOut = (chunk, isErr) => {
    const decoded = (isErr ? errDec : outDec).decode(chunk, { stream: true });
    const room = MAX_OUTPUT - (stdout.length + progStderr.length);
    if (decoded.length > room) {
      const piece = decoded.slice(0, Math.max(0, room));
      if (isErr) progStderr += piece;
      else stdout += piece;
      outputOverflow = true;
      throw harness.stopSentinel;
    }
    if (isErr) progStderr += decoded;
    else stdout += decoded;
  };

  const fds = [
    new OpenFile(new File(new TextEncoder().encode(String(stdin ?? '')))),
    new ConsoleStdout((b) => appendOut(b, false)),
    new ConsoleStdout((b) => appendOut(b, true)),
    new PreopenDirectory('.', [])
  ];
  const wasi = new WASI(['a.wasm'], [], fds);
  const mod = await WebAssembly.compile(compiled.wasm);
  inst = await WebAssembly.instantiate(mod, {
    wasi_snapshot_preview1: wasi.wasiImport,
    t: harness.imports
  });

  let exitCode = 0;
  let error = '';
  try {
    exitCode = wasi.start(inst);
  } catch (caught) {
    if (caught !== harness.stopSentinel) {
      exitCode = 1;
      error = String(caught?.message || caught);
    }
  }

  stdout += outDec.decode();
  progStderr += errDec.decode();

  if (outputOverflow) {
    exitCode = 1;
    error = 'Stopped: too much output.';
  } else if (progStderr && !error && exitCode !== 0) {
    error = progStderr.trim();
  } else if (progStderr && !error) {
    stdout += progStderr;
  }

  return {
    stdout,
    error,
    exitCode,
    truncated: harness.isTruncated() || outputOverflow,
    trace: harness.trace
  };
}

if (typeof self !== 'undefined') {
  let runtime = null;

  const boot = (async () => {
    const [clangMod, wasiShim, wtsMod, cWasmResp] = await Promise.all([
      import(CLANG_URL),
      import(WASI_URL),
      import(`${WTS_BASE}web-tree-sitter.js`),
      fetch(TSC_WASM_URL)
    ]);
    if (!cWasmResp.ok) {
      throw new Error(`Failed to fetch tree-sitter-c grammar (${cWasmResp.status})`);
    }
    const [, , cWasmBuf] = await Promise.all([
      clangMod.runClang(null, {}, { fetchProgress: () => {} }),
      wtsMod.Parser.init({ locateFile: () => `${WTS_BASE}web-tree-sitter.wasm` }),
      cWasmResp.arrayBuffer()
    ]);
    const cLang = await wtsMod.Language.load(new Uint8Array(cWasmBuf));
    const parser = new wtsMod.Parser();
    parser.setLanguage(cLang);
    runtime = { runClang: clangMod.runClang, wasiShim, parser };
    self.postMessage({ type: 'ready' });
  })();

  boot.catch((error) => {
    self.postMessage({ type: 'crash', message: `C runtime failed to load: ${error?.message || error}` });
  });

  self.onmessage = async ({ data }) => {
    if (data?.type !== 'run') return;
    try {
      await boot;
      const result = await runC({
        source: data.source,
        stdin: data.stdin ?? '',
        tracing: Boolean(data.tracing),
        ...runtime
      });
      self.postMessage({ type: 'done', ...result });
    } catch (error) {
      self.postMessage({ type: 'crash', message: String(error?.message || error) });
    }
  };
}
