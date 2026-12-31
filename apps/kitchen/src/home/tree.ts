import { newId } from "../id";

/**
 * Every message leads to a new state of the page, and the old one stays. So
 * the cook can go back, and try something else from there.
 */
export type TreeNode<T> = { id: string; parent: string | null; value: T };
export type Tree<T> = { nodes: TreeNode<T>[]; at: string };

const MAX_NODES = 24;

export const plant = <T>(value: T): Tree<T> => {
  const id = newId();
  return { nodes: [{ id, parent: null, value }], at: id };
};

const find = <T>({ nodes }: Tree<T>, id: string) =>
  nodes.find((node) => node.id === id);

export const valueOf = <T>(tree: Tree<T>): T => find(tree, tree.at)!.value;

/** From the beginning to where the cook is now. */
export function pathOf<T>(tree: Tree<T>): TreeNode<T>[] {
  const path: TreeNode<T>[] = [];
  let node = find(tree, tree.at);
  while (node) {
    path.unshift(node);
    node = node.parent === null ? undefined : find(tree, node.parent);
  }
  return path;
}

/** Where the other attempts ended. */
export function othersOf<T>(tree: Tree<T>): TreeNode<T>[] {
  const path = new Set(pathOf(tree).map(({ id }) => id));
  const parents = new Set(tree.nodes.map(({ parent }) => parent));
  return tree.nodes.filter(({ id }) => !path.has(id) && !parents.has(id));
}

/** Changes the current state in place. */
export const amend = <T>(tree: Tree<T>, value: T): Tree<T> => ({
  ...tree,
  nodes: tree.nodes.map((node) =>
    node.id === tree.at ? { ...node, value } : node,
  ),
});

/** Goes on from the current state. The oldest other attempt makes room. */
export function grow<T>(tree: Tree<T>, value: T): Tree<T> {
  const id = newId();
  const grown = {
    nodes: [...tree.nodes, { id, parent: tree.at, value }],
    at: id,
  };
  while (grown.nodes.length > MAX_NODES) {
    const [other] = othersOf(grown);
    // One long path without any: forget how it began.
    const gone = other?.id ?? pathOf(grown)[0].id;
    grown.nodes = grown.nodes
      .filter((node) => node.id !== gone)
      .map((node) => (node.parent === gone ? { ...node, parent: null } : node));
  }
  return grown;
}

export const mapTree = <T>(
  tree: Tree<T>,
  change: (value: T) => T,
): Tree<T> => ({
  ...tree,
  nodes: tree.nodes.map((node) => ({ ...node, value: change(node.value) })),
});

export const goTo = <T>(tree: Tree<T>, id: string): Tree<T> =>
  find(tree, id) ? { ...tree, at: id } : tree;

/** Reads a stored tree. Null if a part of it makes no sense. */
export function parseTree<T>(
  value: unknown,
  parse: (value: unknown) => T | null,
): Tree<T> | null {
  const { nodes, at } = (value ?? {}) as Partial<Tree<unknown>>;
  if (!Array.isArray(nodes) || nodes.length > MAX_NODES) return null;
  const known = new Set<string>();
  const parsed: TreeNode<T>[] = [];
  for (const node of nodes) {
    const kept = parse(node?.value);
    // A parent always stands before its children, so there is no circle.
    if (kept === null || typeof node.id !== "string") return null;
    if (node.parent !== null && !known.has(node.parent)) return null;
    known.add(node.id);
    parsed.push({ id: node.id, parent: node.parent, value: kept });
  }
  return at && known.has(at) ? { nodes: parsed, at } : null;
}
