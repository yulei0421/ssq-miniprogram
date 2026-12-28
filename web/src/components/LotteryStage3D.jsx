import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getLotteryMeta, isSameSelectedBall } from '../lib/lottery.js';
import { getEffectivePixelRatio } from '../lib/renderSupport.js';
import { getBallTexture, getSoftShadowTexture } from '../lib/ballTexture.js';

const BALL_RADIUS = 0.78;

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function buildBallDescriptors(draw, type) {
  if (!draw) return [];
  const meta = getLotteryMeta(type);
  const frontItems = (draw.front || []).map((number, idx) => ({
    zone: 'front',
    number,
    slotIndex: idx,
    colors: meta.front
  }));
  const backItems = (draw.back || []).map((number, idx) => ({
    zone: 'back',
    number,
    slotIndex: frontItems.length + idx,
    colors: meta.back
  }));
  return [...frontItems, ...backItems];
}

function computeSlotLayout(frontCount, totalCount, isNarrow) {
  const spacing = isNarrow ? 1.88 : 2.02;
  const zoneGap = isNarrow ? 0.56 : 0.84;
  const totalWidth = Math.max(0, (totalCount - 1) * spacing + (frontCount > 0 && frontCount < totalCount ? zoneGap : 0));
  const startX = -totalWidth / 2;
  const positions = [];
  for (let i = 0; i < totalCount; i += 1) {
    const extra = i >= frontCount ? zoneGap : 0;
    positions.push(startX + i * spacing + extra);
  }
  const dividerX =
    frontCount > 0 && frontCount < totalCount
      ? (positions[frontCount - 1] + positions[frontCount]) / 2
      : 0;
  return {
    positions,
    dividerX,
    totalWidth,
    outerSpanX: totalWidth + BALL_RADIUS * 2
  };
}

function computePushOffset(index, selectedIndex, isNarrow) {
  if (selectedIndex < 0 || index === selectedIndex) return 0;
  const diff = index - selectedIndex;
  const dir = Math.sign(diff);
  const absDist = Math.abs(diff);
  // 逐球收回让位距离，避免把第二颗邻球挤向外侧球。
  const basePush = isNarrow ? 0.28 : 0.36;
  return dir * Math.max(0, basePush - (absDist - 1) * 0.09);
}

export default function LotteryStage3D({
  draw,
  type,
  selectedBall,
  overlapNumbers,
  reducedMotion,
  onSelectBall,
  onContextLost
}) {
  const containerRef = useRef(null);
  const runtimeRef = useRef(null);
  const propsRef = useRef({
    draw,
    type,
    selectedBall,
    overlapNumbers,
    reducedMotion,
    onSelectBall,
    onContextLost
  });
  propsRef.current = {
    draw,
    type,
    selectedBall,
    overlapNumbers,
    reducedMotion,
    onSelectBall,
    onContextLost
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default'
      });
    } catch {
      propsRef.current.onContextLost?.();
      return undefined;
    }

    const dpr = getEffectivePixelRatio();
    renderer.setPixelRatio(dpr);
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const canvas = renderer.domElement;
    canvas.className = 'stage-3d-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 100);
    camera.position.set(0, 0.52, 11.2);
    camera.lookAt(0, -0.05, 0);

    // 柔和精密打光：主暖白顶光 + 侧冷补光 + 底部微反射环境光
    const hemiLight = new THREE.HemisphereLight('#F6F9FF', '#12203A', 1.18);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.85);
    keyLight.position.set(4.5, 7.5, 9.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#7EB2FF', 0.85);
    rimLight.position.set(-7.2, 2.8, 4.5);
    scene.add(rimLight);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // 精密基座水平刻度细线
    const trackGeo = new THREE.PlaneGeometry(16.2, 0.036);
    const trackMat = new THREE.MeshBasicMaterial({
      color: '#5E78A8',
      transparent: true,
      opacity: 0.22
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.rotation.x = -Math.PI / 2;
    trackMesh.position.set(0, -1.16, 0);
    stageGroup.add(trackMesh);

    // 前后区分隔金属细光柱
    const dividerGroup = new THREE.Group();
    const dividerBarGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.78, 16);
    const dividerBarMat = new THREE.MeshStandardMaterial({
      color: '#8EA8D8',
      emissive: '#35507D',
      emissiveIntensity: 0.55,
      metalness: 0.75,
      roughness: 0.25,
      transparent: true,
      opacity: 0.62
    });
    const dividerBar = new THREE.Mesh(dividerBarGeo, dividerBarMat);
    dividerBar.position.y = -0.06;
    dividerGroup.add(dividerBar);

    const dividerDotGeo = new THREE.RingGeometry(0.12, 0.16, 24);
    const dividerDotMat = new THREE.MeshBasicMaterial({
      color: '#8EA8D8',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const dividerDot = new THREE.Mesh(dividerDotGeo, dividerDotMat);
    dividerDot.rotation.x = -Math.PI / 2;
    dividerDot.position.y = -1.15;
    dividerGroup.add(dividerDot);
    stageGroup.add(dividerGroup);

    // 球体与更精致纤细的高亮光环
    const sphereGeo = new THREE.SphereGeometry(BALL_RADIUS, 44, 34);
    const haloGeo = new THREE.RingGeometry(BALL_RADIUS * 1.07, BALL_RADIUS * 1.155, 56);
    const shadowGeo = new THREE.PlaneGeometry(BALL_RADIUS * 2.35, BALL_RADIUS * 2.35);
    const shadowTexture = getSoftShadowTexture();

    const state = {
      scene,
      camera,
      renderer,
      stageGroup,
      dividerGroup,
      sphereGeo,
      haloGeo,
      shadowGeo,
      shadowTexture,
      ballNodes: [],
      pickTargets: [],
      viewportWidth: 1200,
      viewportHeight: 280,
      isNarrow: false,
      outerSpanX: 14.5,
      frontCount: 6,
      yawTarget: 0,
      pitchTarget: 0,
      yawCurrent: 0,
      pitchCurrent: 0,
      dragging: false,
      pointerDownPos: null,
      lastPointerPos: null,
      hoveredNode: null,
      lastIssueKey: '',
      transitionStart: 0,
      lastActivityAt: performance.now(),
      rafId: 0,
      disposed: false,
      wake: null
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    function applyLayoutForViewport() {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const isNarrow = width < 640;
      state.viewportWidth = width;
      state.viewportHeight = height;
      state.isNarrow = isNarrow;

      const totalCount = state.ballNodes.length;
      if (totalCount > 0) {
        const { positions, dividerX, outerSpanX } = computeSlotLayout(
          state.frontCount,
          totalCount,
          isNarrow
        );
        state.outerSpanX = outerSpanX;
        dividerGroup.position.set(dividerX, 0, 0);
        state.ballNodes.forEach((node, idx) => {
          node.targetX = positions[idx];
        });
      }

      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      // 桌面宽屏精确控制 7 颗球占据 63%–66% 横向视觉宽度，窄屏保持约 89% 清晰铺排
      const targetFillRatio = isNarrow ? 0.89 : width >= 1024 ? 0.65 : 0.76;
      const distForWidth =
        state.outerSpanX / targetFillRatio / (2 * Math.tan(vFovRad / 2) * camera.aspect);
      const minVerticalSpan = isNarrow ? BALL_RADIUS * 3.85 : BALL_RADIUS * 4.25;
      const distForHeight = minVerticalSpan / (2 * Math.tan(vFovRad / 2));
      const targetZ = clamp(Math.max(distForWidth, distForHeight), 6.2, 24.5);

      camera.position.set(0, isNarrow ? 0.36 : 0.48, targetZ);
      camera.lookAt(0, -0.06, 0);
      camera.updateProjectionMatrix();
    }

    function syncBallsToDraw(currentDraw, currentType, overlap, isReduced) {
      const descriptors = buildBallDescriptors(currentDraw, currentType);
      const frontCount = (currentDraw?.front || []).length;
      state.frontCount = frontCount;

      const rect = container.getBoundingClientRect();
      const isNarrow = Math.max(1, Math.round(rect.width)) < 640;
      state.isNarrow = isNarrow;

      const { positions, dividerX, outerSpanX } = computeSlotLayout(
        frontCount,
        descriptors.length,
        isNarrow
      );
      state.outerSpanX = outerSpanX;
      dividerGroup.position.set(dividerX, 0, 0);
      dividerGroup.visible = descriptors.length > 0 && frontCount > 0 && frontCount < descriptors.length;

      const prevPosMap = new Map();
      for (const node of state.ballNodes) {
        prevPosMap.set(`${node.zone}:${node.number}`, node.group.position.clone());
      }

      const now = performance.now();
      const issueKey = `${currentType}:${currentDraw?.issue || ''}`;
      const isNewIssue = state.lastIssueKey !== '' && state.lastIssueKey !== issueKey;
      state.lastIssueKey = issueKey;
      state.transitionStart = now;

      while (state.ballNodes.length > descriptors.length) {
        const removed = state.ballNodes.pop();
        stageGroup.remove(removed.group);
        removed.ballMat.dispose();
        removed.haloMat.dispose();
        removed.shadowMat.dispose();
      }

      while (state.ballNodes.length < descriptors.length) {
        const group = new THREE.Group();
        const ballMat = new THREE.MeshPhysicalMaterial({
          color: '#FFFFFF',
          roughness: 0.2,
          metalness: 0.04,
          clearcoat: 0.78,
          clearcoatRoughness: 0.14
        });
        const mesh = new THREE.Mesh(sphereGeo, ballMat);
        group.add(mesh);

        const haloMat = new THREE.MeshBasicMaterial({
          color: '#FFFFFF',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.z = -0.06;
        group.add(halo);

        const shadowMat = new THREE.MeshBasicMaterial({
          map: shadowTexture,
          transparent: true,
          opacity: 0.56,
          depthWrite: false
        });
        const shadow = new THREE.Mesh(shadowGeo, shadowMat);
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = -1.14;
        group.add(shadow);

        stageGroup.add(group);
        state.ballNodes.push({
          group,
          mesh,
          ballMat,
          halo,
          haloMat,
          shadow,
          shadowMat,
          zone: 'front',
          number: '',
          targetX: 0,
          startPos: new THREE.Vector3(),
          animStartAt: 0,
          animDuration: 0,
          isOverlap: false,
          overlapUntil: 0,
          glowColor: '#FFFFFF'
        });
      }

      state.pickTargets = [];

      descriptors.forEach((item, index) => {
        const node = state.ballNodes[index];
        const targetX = positions[index];
        const texture = getBallTexture({
          number: item.number,
          mainColor: item.colors.color,
          deepColor: item.colors.deepColor,
          glowColor: item.colors.glowColor
        });

        node.zone = item.zone;
        node.number = item.number;
        node.glowColor = item.colors.glowColor;
        node.targetX = targetX;
        node.mesh.userData = { zone: item.zone, number: item.number, nodeIndex: index };

        node.ballMat.map = texture;
        node.ballMat.needsUpdate = true;
        node.haloMat.color.set(item.colors.glowColor);

        const overlapSet = item.zone === 'back' ? overlap?.back : overlap?.front;
        node.isOverlap = Boolean(isNewIssue && overlapSet && overlapSet.has(item.number));
        node.overlapUntil = node.isOverlap ? now + 1350 : 0;

        if (isReduced) {
          node.startPos.set(targetX, 0, 0);
          node.group.position.set(targetX, 0, 0);
          node.animDuration = 0;
        } else if (isNewIssue) {
          const previous = prevPosMap.get(`${item.zone}:${item.number}`);
          if (previous) {
            node.startPos.copy(previous);
          } else {
            node.startPos.set(targetX + (index % 2 === 0 ? -0.45 : 0.45), 1.45, -1.1);
          }
          node.animStartAt = now + index * 42;
          node.animDuration = 560;
        } else {
          node.startPos.set(targetX, 0.9, -0.5);
          // 首帧从各自槽位入场，避免从原点向外插值时七球挤在一起。
          node.group.position.copy(node.startPos);
          node.animStartAt = now + index * 35;
          node.animDuration = 460;
        }

        state.pickTargets.push(node.mesh);
      });

      applyLayoutForViewport();
      state.lastActivityAt = now;
      state.wake?.();
    }

    function pickBallAtClientPoint(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(state.pickTargets, false);
      if (!hits.length) return null;
      const hitData = hits[0].object.userData;
      return hitData ? { zone: hitData.zone, number: hitData.number, nodeIndex: hitData.nodeIndex } : null;
    }

    function handlePointerDown(event) {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      state.pointerDownPos = { x: event.clientX, y: event.clientY, pointerType: event.pointerType };
      state.lastPointerPos = { x: event.clientX, y: event.clientY };
      if (event.pointerType === 'mouse') {
        state.dragging = true;
      }
      state.lastActivityAt = performance.now();
      state.wake?.();
    }

    function handlePointerMove(event) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (state.dragging && event.pointerType === 'mouse' && state.lastPointerPos) {
        const dx = event.clientX - state.lastPointerPos.x;
        const dy = event.clientY - state.lastPointerPos.y;
        state.lastPointerPos = { x: event.clientX, y: event.clientY };
        state.yawTarget = clamp(state.yawTarget + dx * 0.004, -0.2, 0.2);
        state.pitchTarget = clamp(state.pitchTarget + dy * 0.003, -0.12, 0.12);
        state.lastActivityAt = performance.now();
        state.wake?.();
        return;
      }

      if (event.pointerType === 'mouse') {
        const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
        if (!propsRef.current.reducedMotion) {
          state.yawTarget = clamp(nx * 0.045, -0.06, 0.06);
          state.pitchTarget = clamp(ny * 0.03, -0.045, 0.045);
        }
        const hit = pickBallAtClientPoint(event.clientX, event.clientY);
        state.hoveredNode = hit ? hit.nodeIndex : null;
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        state.lastActivityAt = performance.now();
        state.wake?.();
      }
    }

    function handlePointerUp(event) {
      const down = state.pointerDownPos;
      state.dragging = false;
      state.pointerDownPos = null;
      state.lastPointerPos = null;
      if (event.pointerType === 'mouse') {
        state.yawTarget = 0;
        state.pitchTarget = 0;
        canvas.style.cursor = state.hoveredNode !== null ? 'pointer' : 'grab';
      }

      if (down) {
        const dist = Math.hypot(event.clientX - down.x, event.clientY - down.y);
        const threshold = down.pointerType === 'touch' ? 10 : 6;
        if (dist <= threshold) {
          const hit = pickBallAtClientPoint(event.clientX, event.clientY);
          if (hit) {
            propsRef.current.onSelectBall?.({ zone: hit.zone, number: hit.number });
          }
        }
      }
      state.lastActivityAt = performance.now();
      state.wake?.();
    }

    function handlePointerLeave() {
      state.dragging = false;
      state.hoveredNode = null;
      state.yawTarget = 0;
      state.pitchTarget = 0;
      canvas.style.cursor = 'grab';
      state.lastActivityAt = performance.now();
      state.wake?.();
    }

    function handleContextLost(event) {
      event.preventDefault();
      propsRef.current.onContextLost?.();
    }

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointercancel', handlePointerLeave);
    canvas.addEventListener('pointerleave', handlePointerLeave);
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    function renderFrame(now) {
      if (state.disposed) return;
      state.rafId = 0;

      if (document.hidden) {
        return;
      }

      const { selectedBall: activeBall, reducedMotion: isReduced } = propsRef.current;
      const selectedIdx = activeBall
        ? state.ballNodes.findIndex((node) =>
            isSameSelectedBall({ zone: node.zone, number: node.number }, activeBall)
          )
        : -1;
      const anyNodeSelected = selectedIdx >= 0;

      // 平滑相机组角度微调并回正
      const lerpAngle = isReduced ? 1 : 0.12;
      state.yawCurrent += (state.yawTarget - state.yawCurrent) * lerpAngle;
      state.pitchCurrent += (state.pitchTarget - state.pitchCurrent) * lerpAngle;
      stageGroup.rotation.y = state.yawCurrent;
      stageGroup.rotation.x = state.pitchCurrent;

      let needsNextFrame =
        Math.abs(state.yawTarget - state.yawCurrent) > 0.0008 ||
        Math.abs(state.pitchTarget - state.pitchCurrent) > 0.0008 ||
        state.dragging;

      const tSeconds = now * 0.001;
      const isNarrow = state.isNarrow;

      state.ballNodes.forEach((node, index) => {
        const isSelected = index === selectedIdx;
        const isDimmed = anyNodeSelected && !isSelected;
        const isHovered = state.hoveredNode === index;
        const inOverlapPulse = !isReduced && node.overlapUntil > now;

        // 选中某球时，相邻球沿 X 轴轻微向外让位形成呼吸间距，防止遮挡
        const pushX = computePushOffset(index, selectedIdx, isNarrow);
        const goalX = node.targetX + pushX;

        // 1. 切期重排弧线位置
        let baseX = goalX;
        let baseY = 0;
        let baseZ = 0;
        let spinY = 0;

        if (!isReduced && node.animDuration > 0) {
          const elapsed = now - node.animStartAt;
          if (elapsed < 0) {
            baseX = node.startPos.x;
            baseY = node.startPos.y;
            baseZ = node.startPos.z;
            needsNextFrame = true;
          } else if (elapsed < node.animDuration) {
            const p = clamp(elapsed / node.animDuration, 0, 1);
            const eased = easeOutCubic(p);
            baseX = THREE.MathUtils.lerp(node.startPos.x, goalX, eased);
            const arc = Math.sin(p * Math.PI) * 0.56;
            baseY = THREE.MathUtils.lerp(node.startPos.y, 0, eased) + arc;
            baseZ = THREE.MathUtils.lerp(node.startPos.z, 0, eased) + Math.sin(p * Math.PI) * 0.24;
            spinY = (1 - eased) * 0.36 * (index % 2 === 0 ? 1 : -1);
            needsNextFrame = true;
          } else {
            node.animDuration = 0;
          }
        }

        // 2. 选中/悬停/待机轻浮目标（收敛窄屏缩放与前移，避免任何邻球遮挡）
        const idleActive = !isReduced && now - state.lastActivityAt < 11000;
        const floatY = idleActive ? Math.sin(tSeconds * 1.45 + index * 0.72) * 0.036 : 0;
        if (idleActive) {
          needsNextFrame = true;
        }

        const selectedLiftY = isNarrow ? 0.16 : 0.22;
        const selectedPopZ = isNarrow ? 0.38 : 0.42;
        const selectedScale = isNarrow ? 1.09 : 1.12;
        const dimmedScale = isNarrow ? 0.9 : 0.92;

        const targetY = baseY + floatY + (isSelected ? selectedLiftY : isHovered ? 0.09 : 0);
        const depthOffset = isSelected ? selectedPopZ : isDimmed ? -0.3 : isHovered ? 0.2 : 0;
        const targetZ = baseZ + depthOffset;
        // 沿相机视线前后移动，抵消透视造成的横向漂移，保持两端球的屏幕间距。
        const targetX = baseX * (1 - depthOffset / (camera.position.z - baseZ));
        const targetScale = isSelected ? selectedScale : isDimmed ? dimmedScale : isHovered ? 1.04 : 1.0;

        const lerpPos = isReduced ? 1 : 0.18;
        node.group.position.x += (targetX - node.group.position.x) * lerpPos;
        node.group.position.y += (targetY - node.group.position.y) * lerpPos;
        node.group.position.z += (targetZ - node.group.position.z) * lerpPos;

        const nextScale = node.mesh.scale.x + (targetScale - node.mesh.scale.x) * lerpPos;
        node.mesh.scale.setScalar(nextScale);

        if (
          Math.abs(targetX - node.group.position.x) > 0.002 ||
          Math.abs(targetY - node.group.position.y) > 0.002 ||
          Math.abs(targetZ - node.group.position.z) > 0.002 ||
          Math.abs(targetScale - nextScale) > 0.002
        ) {
          needsNextFrame = true;
        }

        // 校准球体朝向：根据每颗球相对摄像机的水平与垂直透视夹角精准对准摄像机，消除两侧球数字偏移，并严控待机微摆在 ±0.035 rad 以内
        const dz = Math.max(2, camera.position.z - node.group.position.z);
        const aimYaw = Math.atan2(-node.group.position.x, dz);
        const aimPitch = Math.atan2(camera.position.y - node.group.position.y, dz) * 0.55;
        const gentleSway = idleActive ? Math.sin(tSeconds * 1.05 + index * 0.9) * 0.03 : 0;

        node.mesh.rotation.y = aimYaw + spinY + gentleSway;
        node.mesh.rotation.x = -aimPitch + (isSelected ? -0.02 : 0);

        // 光环也精准对准摄像机，确保圆环端正不拉扁
        node.halo.rotation.y = aimYaw;
        node.halo.rotation.x = -aimPitch;

        // 退隐与高亮材质反馈
        const targetTint = isDimmed ? 0.56 : 1.0;
        const curTint = node.ballMat.color.r;
        const nextTint = curTint + (targetTint - curTint) * (isReduced ? 1 : 0.18);
        node.ballMat.color.setRGB(nextTint, nextTint, nextTint);
        if (Math.abs(targetTint - nextTint) > 0.005) {
          needsNextFrame = true;
        }

        // 精致选中光环 / 重号脉冲光环
        let haloOpacity = 0;
        let haloScale = 1;
        if (isSelected) {
          haloOpacity = isReduced ? 0.88 : 0.78 + Math.sin(tSeconds * 3.8) * 0.14;
          haloScale = isReduced ? 1.05 : 1.04 + Math.sin(tSeconds * 3.8) * 0.025;
          if (!isReduced) needsNextFrame = true;
        } else if (inOverlapPulse) {
          const remain = (node.overlapUntil - now) / 1350;
          haloOpacity = Math.sin(remain * Math.PI * 2) * 0.45 + 0.22;
          haloScale = 1.02 + (1 - remain) * 0.12;
          needsNextFrame = true;
        } else if (isHovered) {
          haloOpacity = 0.38;
          haloScale = 1.02;
        }

        node.haloMat.opacity = clamp(haloOpacity, 0, 1);
        node.halo.scale.setScalar(haloScale);
        node.halo.visible = node.haloMat.opacity > 0.01;

        // 地面投影随浮起高度自然缩放衰减
        const heightAboveFloor = Math.max(0, node.group.position.y + 1.14);
        const shadowScale = clamp(1.12 - heightAboveFloor * 0.14, 0.54, 1.08);
        node.shadow.position.y = -1.14 - node.group.position.y;
        node.shadow.scale.setScalar(shadowScale);
        node.shadowMat.opacity = clamp(0.58 - heightAboveFloor * 0.12, 0.16, 0.56) * (isDimmed ? 0.65 : 1);
      });

      renderer.render(scene, camera);

      if (needsNextFrame && !state.disposed) {
        state.rafId = window.requestAnimationFrame(renderFrame);
      }
    }

    state.wake = () => {
      if (state.disposed || document.hidden) return;
      if (!state.rafId) {
        state.rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (state.rafId) {
          window.cancelAnimationFrame(state.rafId);
          state.rafId = 0;
        }
      } else {
        state.lastActivityAt = performance.now();
        state.wake();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        applyLayoutForViewport();
        state.wake();
      });
      resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', applyLayoutForViewport);
    }

    runtimeRef.current = {
      state,
      syncBallsToDraw
    };

    syncBallsToDraw(
      propsRef.current.draw,
      propsRef.current.type,
      propsRef.current.overlapNumbers,
      propsRef.current.reducedMotion
    );

    return () => {
      state.disposed = true;
      if (state.rafId) {
        window.cancelAnimationFrame(state.rafId);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', applyLayoutForViewport);
      }
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerLeave);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('webglcontextlost', handleContextLost, false);

      for (const node of state.ballNodes) {
        node.ballMat.dispose();
        node.haloMat.dispose();
        node.shadowMat.dispose();
      }
      sphereGeo.dispose();
      haloGeo.dispose();
      shadowGeo.dispose();
      trackGeo.dispose();
      trackMat.dispose();
      dividerBarGeo.dispose();
      dividerBarMat.dispose();
      dividerDotGeo.dispose();
      dividerDotMat.dispose();
      renderer.dispose();
      runtimeRef.current = null;
    };
  }, []);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    runtime.syncBallsToDraw(draw, type, overlapNumbers, reducedMotion);
  }, [draw, type, overlapNumbers, reducedMotion]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    runtime.state.lastActivityAt = performance.now();
    runtime.state.wake?.();
  }, [selectedBall, reducedMotion]);

  return (
    <div
      ref={containerRef}
      className="stage-3d-viewport"
      data-testid="lottery-stage-3d"
      role="presentation"
    />
  );
}
