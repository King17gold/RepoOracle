"use client";

import { useMemo, useState } from "react";
import { formatTokens } from "@/lib/tokens";
import type { RepoFile } from "@/lib/types";

interface Node {
  name: string;
  path: string;
  children: Map<string, Node>;
  file?: RepoFile;
}

function buildTree(files: RepoFile[]): Node {
  const root: Node = { name: "", path: "", children: new Map() };
  for (const file of files) {
    const parts = file.path.split("/");
    let node = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join("/");
      if (!node.children.has(part))
        node.children.set(part, { name: part, path, children: new Map() });
      node = node.children.get(part)!;
      if (i === parts.length - 1) node.file = file;
    });
  }
  return root;
}

function TreeNode({
  node,
  depth,
  included,
  selected,
  onSelect,
  forceOpen,
}: {
  node: Node;
  depth: number;
  included: Set<string>;
  selected: string | null;
  onSelect: (path: string) => void;
  forceOpen: boolean;
}) {
  const [open, setOpen] = useState(depth < 1);
  const children = [...node.children.values()].sort((a, b) =>
    a.file && !b.file ? 1 : !a.file && b.file ? -1 : a.name.localeCompare(b.name),
  );
  const isOpen = forceOpen || open;

  if (node.file) {
    const inPack = included.has(node.file.path);
    return (
      <button
        type="button"
        className={`tree-file ${selected === node.file.path ? "selected" : ""} ${inPack ? "" : "omitted"}`}
        style={{ paddingLeft: 12 + depth * 14 }}
        onClick={() => onSelect(node.file!.path)}
        title={inPack ? node.file.path : `${node.file.path} — omitted from pack (budget)`}
      >
        <span className="tree-name">{node.name}</span>
        <span className="tree-tokens">{formatTokens(node.file.tokens)}</span>
      </button>
    );
  }

  return (
    <div>
      {node.path && (
        <button
          type="button"
          className="tree-dir"
          style={{ paddingLeft: 12 + depth * 14 }}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={isOpen}
        >
          <span className="tree-caret">{isOpen ? "▾" : "▸"}</span>
          <span className="tree-name">{node.name}/</span>
        </button>
      )}
      {isOpen &&
        children.map((child) => (
          <TreeNode
            key={child.path}
            node={child}
            depth={node.path ? depth + 1 : depth}
            included={included}
            selected={selected}
            onSelect={onSelect}
            forceOpen={forceOpen}
          />
        ))}
    </div>
  );
}

export default function FileTree({
  files,
  includedPaths,
  selected,
  onSelect,
}: {
  files: RepoFile[];
  includedPaths: string[];
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const [query, setQuery] = useState("");
  const included = useMemo(() => new Set(includedPaths), [includedPaths]);
  const visible = useMemo(
    () =>
      query
        ? files.filter((f) => f.path.toLowerCase().includes(query.toLowerCase()))
        : files,
    [files, query],
  );
  const tree = useMemo(() => buildTree(visible), [visible]);

  return (
    <div className="file-tree">
      <input
        className="tree-search"
        placeholder="Filter files…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Filter files"
      />
      <div className="tree-scroll">
        <TreeNode
          node={tree}
          depth={0}
          included={included}
          selected={selected}
          onSelect={onSelect}
          forceOpen={Boolean(query)}
        />
        {visible.length === 0 && <p className="muted pad">No files match.</p>}
      </div>
      <p className="tree-legend">
        Token estimate per file · <span className="omitted-swatch">dimmed</span> =
        omitted from pack
      </p>
    </div>
  );
}
