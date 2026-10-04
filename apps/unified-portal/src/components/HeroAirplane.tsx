'use client';

import { Suspense, useRef, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF, Environment, Preload } from '@react-three/drei';
import * as THREE from 'three';

function Model() {
  const { scene } = useGLTF('/models/airplane.glb');
  const outerGroup = useRef<THREE.Group>(null);
  const rollGroup = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  
  // Smoothly interpolated scroll value
  const scrollT = useRef(0);

  useFrame((state, delta) => {
    if (!outerGroup.current || !rollGroup.current) return;
    
    // 1. Calculate scroll progress
    const scrollY = window.scrollY;
    
    // Target T moves forward as you scroll down
    const targetT = scrollY * 0.005; 
    
    // Smoothly catch up to the scroll position
    scrollT.current = THREE.MathUtils.lerp(scrollT.current, targetT, delta * 5);
    const t = scrollT.current;
    
    const isMobile = viewport.width < 12;
    const radiusX = isMobile ? viewport.width * 0.45 : 6.0;
    const radiusZ = 4.0;
    
    // 2. Define the zigzag flight path
    const getPathPos = (time: number) => {
      return new THREE.Vector3(
        // Zigzag heavily left and right
        Math.sin(time * 1.5) * radiusX,
        // Move up and down to make it dynamic
        Math.sin(time * 2.2) * 2.5,
        // Weave in and out of depth
        Math.cos(time * 1.0) * radiusZ
      );
    };

    const pathPos = getPathPos(t);
    const pathNextPos = getPathPos(t + 0.1); 
    
    // 3. Define the static "Hero" rest pose (facing straight at user)
    // Placed slightly to the right so it doesn't block the main text on desktop
    const restCenterX = isMobile ? 0 : 1.8;
    const restCenterY = isMobile ? 0 : -0.2;
    const restPos = new THREE.Vector3(restCenterX, restCenterY, 1.0);
    const restTarget = new THREE.Vector3(restCenterX, restCenterY, 10); // Look straight out (+Z)
    
    // 4. Blend based on scroll (0 at top, 1 after 300px of scroll)
    const blend = THREE.MathUtils.clamp(scrollY / 300, 0, 1);
    
    // Smooth the blend so it doesn't snap if user scrolls instantly
    const smoothBlend = THREE.MathUtils.smoothstep(blend, 0, 1);
    
    const currentPos = restPos.clone().lerp(pathPos, smoothBlend);
    const currentNextPos = restTarget.clone().lerp(pathNextPos, smoothBlend);
    
    // Add a continuous tiny idle bob so it feels alive even when not scrolling
    const idleTime = state.clock.getElapsedTime();
    currentPos.y += Math.sin(idleTime * 2) * 0.15;
    currentNextPos.y += Math.sin(idleTime * 2) * 0.15;
    
    // Apply position and lookAt
    outerGroup.current.position.copy(currentPos);
    outerGroup.current.lookAt(currentNextPos);
    
    // 5. Calculate Bank (Roll)
    // When blend is 0, bank is 0. As blend approaches 1, bank follows turn rate.
    let targetRoll = 0;
    if (smoothBlend > 0.01) {
      // Calculate derivatives for turn rate based on the path
      const dx = Math.cos(t * 1.5) * 1.5 * radiusX;
      const dz = -Math.sin(t * 1.0) * 1.0 * radiusZ;
      const ddx = -Math.sin(t * 1.5) * 2.25 * radiusX;
      const ddz = -Math.cos(t * 1.0) * 1.0 * radiusZ;
      
      const turnRate = (dz * ddx - dx * ddz) / (dx * dx + dz * dz + 0.001); // avoid div by 0
      const maxBank = Math.PI / 2.2; 
      
      // Scale roll by the blend factor so it levels out when returning to top
      targetRoll = THREE.MathUtils.clamp(-Math.atan(turnRate * 4.0), -maxBank, maxBank) * smoothBlend;
    }
    
    rollGroup.current.rotation.z = THREE.MathUtils.lerp(rollGroup.current.rotation.z, targetRoll, delta * 5);
  });

  return (
    <group ref={outerGroup}>
      <group ref={rollGroup}>
        {/* Model organically points +X, rotate -90 on Y to point +Z */}
        <group rotation={[0, -Math.PI / 2, 0]}>
          <primitive object={scene} scale={0.08} />
        </group>
      </group>
    </group>
  );
}

export default function HeroAirplane() {
  return (
    <div className="fixed inset-0 z-40 pointer-events-none" style={{ opacity: 0.95 }}>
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
