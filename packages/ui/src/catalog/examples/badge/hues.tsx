import { Badge, Flex } from "@cairn/ui";

const hosts = [
  { name: "Maya", hue: "teal" },
  { name: "Blender", hue: "orange" },
  { name: "Unity", hue: "violet" },
  { name: "Houdini", hue: "red" },
  { name: "Unreal", hue: "blue" },
  { name: "Python", hue: "yellow" },
  { name: "Substance", hue: "green" },
  { name: "Krita", hue: "pink" },
] as const;

export default function BadgeHues() {
  return (
    <Flex align="center" gap="2" wrap="wrap">
      {hosts.map(({ name, hue }) => (
        <Badge hue={hue} key={name}>
          {name}
        </Badge>
      ))}
    </Flex>
  );
}
