'use client';

import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF, Environment, Float, Preload } from '@react-three/drei';
import * as THREE from 'three';

function Model() {
  // Make sure this GLB file matches the path in public/models
  const { scene } = useGLTF('/models/airplane.glb');
  const group = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (group.current) {
      // Gentle forward tilt
      group.current.rotation.x = Math.PI / 16;
      // Tilt sideways based on mouse position
      group.current.rotation.z = (state.pointer.x * Math.PI) / -8;
      group.current.rotation.y = (state.pointer.x * Math.PI) / 8;
    }
  });

  return (
    <group ref={group} dispose={null}>
      <Float
        speed={1.5}
        rotationIntensity={0.2}
        floatIntensity={1}
        floatingRange={[-0.5, 0.5]}
      >
        <primitive object={scene} scale={0.5} position={[0, -1, 0]} />
      </Float>
    </group>
  );
}

export default function HeroAirplane() {
  return (
    <div className="absolute inset-0 z-0 pointer-events-none" style={{ opacity: 0.8 }}>
      <Canvas camera={{ position: [5, 2, 8], fov: 45 }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 10, 5]} intensity={1} castShadow />
        <Environment preset="city" />
        <Suspense fallback={null}>
          <Model />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  );
}

// Preload to avoid blocking
// useGLTF.preload('/models/airplane.glb');
