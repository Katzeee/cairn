import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { CodeBlock, Icon, IconButton, Tooltip } from "@cairn/ui";

const snippet = `import maya.cmds as cmds

for node in cmds.ls(selection=True):
    cmds.setAttr(f"{node}.visibility", False)
print("Hidden", len(cmds.ls(selection=True)), "nodes")`;

export default function CodeBlockExample() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <CodeBlock
      actions={
        <Tooltip content={copied ? "Copied" : "Copy"}>
          <IconButton aria-label="Copy" onClick={() => void copy()} size="sm" variant="ghost">
            <Icon glyph={copied ? Check : Copy} size="xs" />
          </IconButton>
        </Tooltip>
      }
      aria-label="Script"
      label="Python"
      language="python"
      lineNumbers
      wrap
    >
      {snippet}
    </CodeBlock>
  );
}
