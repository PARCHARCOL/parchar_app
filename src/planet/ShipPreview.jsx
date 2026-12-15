/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RotateCcw, X } from "lucide-react";
import { loadTravelShipAsset } from "./ship-model";

export default function ShipPreview({ onClose }) {
  const dialog = useRef(null), viewport = useRef(null), reset = useRef(null);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    const host = viewport.current;
    let renderer, controls, frame, disposed = false;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setStatus("error");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#273337");
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.93;
    scene.add(new THREE.HemisphereLight("#fff0d9", "#8998ae", 2.2));
    const key = new THREE.DirectionalLight("#fff0d7", 3.2);
    key.position.set(6, 12, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#c5dfff", 2.1);
    rim.position.set(-8, 5, -7);
    scene.add(rim);
    const resize = () => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    loadTravelShipAsset().then((asset) => {
      if (disposed) return;
      const model = asset.scene.clone(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
      scene.add(model);
      model.updateMatrixWorld(true);
      reset.current = () => {
        const direction = new THREE.Vector3(1.2, 0.65, 1.4).normalize();
        const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize();
        const up = new THREE.Vector3().crossVectors(direction, right).normalize();
        const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.84;
        const point = new THREE.Vector3();
        let distance = radius;
        model.traverse(part => {
          const positions = part.geometry?.attributes.position;
          if (!positions) return;
          for (let i = 0; i < positions.count; i += 8) {
            point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld).sub(center);
            distance = Math.max(distance, point.dot(direction) + Math.max(
              Math.abs(point.dot(right)) / (tangent * camera.aspect),
              Math.abs(point.dot(up)) / tangent,
            ));
          }
        });
        controls.target.copy(center);
        camera.position.copy(center).addScaledVector(direction, distance);
        controls.minDistance = radius * 0.65;
        controls.maxDistance = radius * 8;
        controls.update();
      };
      reset.current();
      setStatus("ready");
    }).catch(() => !disposed && setStatus("error"));
    const render = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(render);
    };
    render();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      reset.current = null;
    };
  }, []);
  return (
    <dialog ref={dialog} className="pl-ship-preview" aria-label="Vista de la nave" onClose={onClose}>
      <header>
        <h2>Nave JOSIDIA03 - escudo Parchar</h2>
        <div>
          <button type="button" title="Restablecer vista" aria-label="Restablecer vista" onClick={() => reset.current?.()}><RotateCcw size={19} /></button>
          <button type="button" title="Cerrar vista" aria-label="Cerrar vista" onClick={onClose}><X size={20} /></button>
        </div>
      </header>
      <div className="pl-ship-preview-canvas" ref={viewport}>
        {status !== "ready" && <p role="status">{status === "error" ? "No se pudo iniciar la vista 3D." : "Cargando nave..."}</p>}
      </div>
    </dialog>
  );
}
