// Estonian ensign for the 3D ships (shared by the full Ship scene and the dashboard preview).
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";

const FLAG_W = 1.05, FLAG_H = 0.67; // 11:7, the official ratio
/** Blue-black-white ensign on a stern staff. The cloth streams astern (apparent wind from the bow) and waves. */
export function EstonianFlag({ position, scale = 1 }: { position: [number, number, number]; scale?: number | [number, number, number] }) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 18, 6); g.translate(-FLAG_W / 2, 0, 0); // hoist at x = 0, fly towards -x
    const p = g.attributes["position"] as THREE.BufferAttribute; const col: number[] = [];
    const blue = new THREE.Color("#0072ce"), black = new THREE.Color("#0a0a0a"), white = new THREE.Color("#f4f6f8");
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); const c = y > FLAG_H / 6 ? blue : y > -FLAG_H / 6 ? black : white; col.push(c.r, c.g, c.b); }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, []);
  const base = useMemo(() => Float32Array.from((geo.attributes["position"] as THREE.BufferAttribute).array), [geo]);
  useFrame((s) => {
    const t = s.clock.elapsedTime; const p = geo.attributes["position"] as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3]!, y = base[i * 3 + 1]!; const along = -x / FLAG_W; // 0 at the hoist, 1 at the fly
      p.setZ(i, Math.sin(x * 7 - t * 6.5 + y * 1.5) * 0.07 * along + Math.sin(x * 3 - t * 3.1) * 0.03 * along);
      p.setY(i, y - along * along * 0.04);
    }
    p.needsUpdate = true; geo.computeVertexNormals();
  });
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.85, 0]}><cylinderGeometry args={[0.018, 0.022, 1.7, 6]} /><meshStandardMaterial color="#d9e2e8" metalness={0.4} roughness={0.4} /></mesh>
      <mesh position={[0, 1.72, 0]}><sphereGeometry args={[0.035, 8, 6]} /><meshStandardMaterial color="#e8c76a" metalness={0.6} roughness={0.3} /></mesh>
      <mesh geometry={geo} position={[-0.01, 1.68 - FLAG_H / 2, 0]}><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.8} /></mesh>
    </group>
  );
}
