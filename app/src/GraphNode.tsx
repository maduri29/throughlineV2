import { memo } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";

type CardData = {
  kind: "scene" | "flashback" | "pill";
  nodeType?: string;
  title: string;
  badge?: string;
  synopsis?: string;
};

export type CardFlowNode = Node<CardData, "card">;

function GraphCardComponent({ data }: NodeProps<CardFlowNode>) {
  const cls = `tln-card tln-card--${data.kind}${data.nodeType ? ` tln-card--t-${data.nodeType}` : ""}`;
  return (
    <div className={cls}>
      <Handle type="target" position={Position.Left} />
      <div className="tln-card__head">
        <span className="tln-card__title">{data.title}</span>
        {data.badge ? <span className="tln-card__badge">{data.badge}</span> : null}
      </div>
      {data.synopsis ? <div className="tln-card__syn">{data.synopsis}</div> : null}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

export default memo(GraphCardComponent);
