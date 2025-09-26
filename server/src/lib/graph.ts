// src/lib/graph.ts
export type NodeData = any;
export type FlowNode = { id: string; type: string; position?: any; data?: NodeData };
export type FlowEdge = { id: string; source: string; target: string; label?: string };

export function nextNodes(currentId: string, edges: FlowEdge[], allNodes: FlowNode[]): FlowNode[] {
  const outs = edges.filter((e) => e.source === currentId);
  const ids = outs.map((e) => e.target);
  return allNodes.filter((n) => ids.includes(n.id));
}

export function findNode(id: string, nodes: FlowNode[]): FlowNode | undefined {
  return nodes.find((n) => n.id === id);
}

export function findTrigger(nodes: FlowNode[]): FlowNode | undefined {
  return nodes.find((n) => n.type === "trigger");
}
