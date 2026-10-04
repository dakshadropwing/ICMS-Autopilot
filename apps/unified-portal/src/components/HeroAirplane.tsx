'use client';

import { Suspense, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, Environment, Preload } from '@react-three/drei';
import * as THREE from 'three';

function Model() {
  const { scene } = useGLTF('/models/airplane.glb');
  const outerGroup = useRef<THREE.Group>(null);
  const rollGroup = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  
  const currentCenter = useRef(new THREE.Vector3(0, 0.5, 0));

  useFrame((state, delta) => {
    if (!outerGroup.current || !rollGroup.current) return;
    
    const t = state.clock.getElapsedTime();
    const isMobile = viewport.width < 12;
    
    const baseCenterX = isMobile ? 0 : -3.0;
    const baseCenterY = 0.5;
    
    // Mouse parallax
    const targetX = baseCenterX + (state.pointer.x * 1.5);
    const targetY = baseCenterY + (state.pointer.y * 1.5);
    currentCenter.current.x = THREE.MathUtils.lerp(currentCenter.current.x, targetX, delta * 2);
    currentCenter.current.y = THREE.MathUtils.lerp(currentCenter.current.y, targetY, delta * 2);

    const speed = 0.25;
    const radiusX = isMobile ? viewport.width * 0.4 : 4.5;
    const radiusZ = 4.0;
    
    // Get position along the figure-8 curve
    const getPos = (time: number) => {
      return new THREE.Vector3(
        // Zigzag: fast left-right sweeping (3x frequency)
        Math.sin(time * speed * 3) * radiusX,
        // Altitude bobbing
        Math.cos(time * speed * 2) * 1.0,
        // Slow depth orbit (1x frequency)
        Math.cos(time * speed) * radiusZ
      );
    };

    const pos = getPos(t);
    const nextPos = getPos(t + 0.05); // Target slightly ahead to look at
    
    pos.add(currentCenter.current);
    nextPos.add(currentCenter.current);
    
    // 1. Move and orient along path using absolute lookAt (bulletproof physics)
    outerGroup.current.position.copy(pos);
    outerGroup.current.lookAt(nextPos);
    
    // 2. Calculate dynamic banking (roll) matching the zigzag derivatives
    const dx = Math.cos(t * speed * 3) * 3 * radiusX * speed;
    const dz = -Math.sin(t * speed) * radiusZ * speed;
    const ddx = -Math.sin(t * speed * 3) * 9 * radiusX * speed * speed;
    const ddz = -Math.cos(t * speed) * radiusZ * speed * speed;
    
    const turnRate = (dz * ddx - dx * ddz) / (dx * dx + dz * dz);
    const maxBank = Math.PI / 3; 
    
    // 3. Apply smooth bank (roll) to the inner group
    const targetRoll = THREE.MathUtils.clamp(-Math.atan(turnRate * 6.0), -maxBank, maxBank);
    rollGroup.current.rotation.z = THREE.MathUtils.lerp(rollGroup.current.rotation.z, targetRoll, delta * 4);
  });

  return (
    <group ref={outerGroup}>
      <group ref={rollGroup}>
        {/* If the model flies backwards or sideways, change the Y rotation here (-Math.PI / 2 or Math.PI / 2) */}
        <group rotation={[0, -Math.PI / 2, 0]}>
          {/* Increased size from 0.045 to 0.075 */}
          <primitive object={scene} scale={0.075} />
        </group>
      </group>
    </group>
  );
}

export default function HeroAirplane() {
  return (
    <div className="absolute inset-0 z-0 pointer-events-none" style={{ opacity: 0.9 }}>
      <Canvas camera={{ position: [0, 0, 12], fov: 45 }}>
        <ambientLight intensity={1.8} />
        <directionalLight position={[10, 15, 10]} intensity={2.5} castShadow />
        <directionalLight position={[-10, -10, -5]} intensity={1.5} color="#10b981" />
        
        <Environment preset="city" />
        <Suspense fallback={null}>
          <Model />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  );
}
