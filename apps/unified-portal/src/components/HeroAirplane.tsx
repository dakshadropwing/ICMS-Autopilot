'use client';

import { Suspense, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, Environment, Preload } from '@react-three/drei';
import * as THREE from 'three';

function Model() {
  const { scene } = useGLTF('/models/airplane.glb');
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();

  useFrame((state) => {
    if (group.current) {
      const t = state.clock.getElapsedTime();
      
      // Speed of the orbit
      const speed = 0.5;
      
      // If mobile (narrow viewport), center the orbit. If desktop, shift to the right (over the calculator).
      const isMobile = viewport.width < 12;
      const centerX = isMobile ? 0 : viewport.width * 0.25;
      
      // Orbit radius
      const radiusX = isMobile ? viewport.width * 0.35 : 4.0;
      const radiusZ = 3.0;
      const centerY = 0;
      
      // Calculate position
      group.current.position.x = centerX + Math.cos(t * speed) * radiusX;
      group.current.position.z = Math.sin(t * speed) * radiusZ;
      group.current.position.y = centerY + Math.sin(t * speed * 2) * 0.4; // slight vertical bobbing
      
      // Calculate rotation to face the direction of travel
      // Velocity vector (derivative of position)
      const dx = -Math.sin(t * speed) * radiusX;
      const dz = Math.cos(t * speed) * radiusZ;
      
      // Base Y rotation to face forward along the path
      let rotY = Math.atan2(dx, dz);
      // The model might be facing a specific axis initially.
      // Usually airplanes in GLB face +Z or -Z. 
      // If it flies backwards or sideways, we add Math.PI / 2 or Math.PI.
      // Assuming it faces +Z by default, Math.atan2(dx, dz) is correct.
      // (If it flies sideways, we will adjust this later, but usually +Math.PI or +Math.PI/2 is needed. 
      // Let's add Math.PI since models often face -Z).
      group.current.rotation.y = rotY + Math.PI; 
      
      // Bank the plane (roll) into the turn
      // The tighter the turn, the more it banks. 
      group.current.rotation.z = Math.PI / 10; 
      
      // Pitch up slightly
      group.current.rotation.x = -Math.PI / 16;
    }
  });

  return (
    <group ref={group} dispose={null}>
      <primitive object={scene} scale={0.035} />
    </group>
  );
}

export default function HeroAirplane() {
  return (
    <div className="absolute inset-0 z-0 pointer-events-none" style={{ opacity: 0.9 }}>
      <Canvas camera={{ position: [0, 0, 10], fov: 45 }}>
        <ambientLight intensity={1.5} />
        <directionalLight position={[10, 10, 5]} intensity={2.5} castShadow />
        <Environment preset="city" />
        <Suspense fallback={null}>
          <Model />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  );
}

// useGLTF.preload('/models/airplane.glb');
