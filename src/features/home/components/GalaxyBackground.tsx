"use client"

import { useEffect, useRef, useState } from "react"
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion"

/**
 * Milky-way particle field: ~9000 points arranged along spiral arms around
 * a bright core, colored with the brand's monochrome + ember gradient
 * (warm near-white core → ember gold → ember red at the rim, no blue —
 * keeps to the one-accent palette). Idly rotates; scrolling the page sends
 * a radial wave rippling through the disk.
 */
const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScroll;
  uniform float uPixelRatio;
  uniform float uWaveAmp;
  uniform float uRadius;

  attribute float aScale;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    vec3 pos = position;

    float dist = length(pos.xz);
    float falloff = smoothstep(0.0, uRadius, dist);
    pos.y += sin(dist * 1.6 - uScroll * 3.2 + uTime * 0.12) * uWaveAmp * falloff;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    gl_PointSize = aScale * uPixelRatio * (26.0 / -mvPosition.z);

    vColor = color;
    vFade = 1.0 - smoothstep(uRadius * 0.55, uRadius * 1.05, dist);
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uOpacity;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.2);

    vec3 color = vColor * (0.5 + glow * 0.5);
    float alpha = glow * vFade * uOpacity;

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

type Props = { className?: string }

const POINT_COUNT = 9000
const BRANCHES = 5
const RADIUS = 5.2
const SPIN = 1.1
const RANDOMNESS = 0.45
const RANDOMNESS_POWER = 2.6

export function GalaxyBackground({ className = "" }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [supported, setSupported] = useState(true)
  const prefersReducedMotion = useReducedMotion()
  const scrollRef = useRef(0)

  const { scrollY } = useScroll()
  useMotionValueEvent(scrollY, "change", (v) => {
    scrollRef.current = v
  })

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    let disposed = false
    let frameId: number | null = null
    let paused = false
    let resizeObserver: ResizeObserver | null = null
    let intersectionObserver: IntersectionObserver | null = null
    /* Three.js loads async, so the teardown for what it creates isn't
       known until the import resolves. Stash it here and have the
       effect's own cleanup call it — otherwise React 18 Strict Mode's
       dev-only double mount leaves the first renderer's WebGL context
       attached to the canvas when the second mount tries to create
       another one on top of it. */
    let innerCleanup: (() => void) | null = null

    import("three")
      .then((THREE) => {
        if (disposed) return

        let renderer: InstanceType<typeof THREE.WebGLRenderer>
        try {
          renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            powerPreference: "low-power",
          })
        } catch {
          setSupported(false)
          return
        }
        renderer.setClearColor(0x000000, 0)
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        /* ACES rolls off overlapping additive points into a soft highlight
           instead of clipping straight to flat white once many points
           stack up near the core. */
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.2

        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 100)
        camera.position.set(0, 2.8, 6.2)
        camera.lookAt(0, 0.1, 0)

        const galaxy = new THREE.Group()
        scene.add(galaxy)

        const insideColor = new THREE.Color("#fff2d9")
        const midColor = new THREE.Color("#ffb547")
        const outsideColor = new THREE.Color("#ff3d00")

        const positions = new Float32Array(POINT_COUNT * 3)
        const colors = new Float32Array(POINT_COUNT * 3)
        const scales = new Float32Array(POINT_COUNT)

        for (let i = 0; i < POINT_COUNT; i++) {
          const i3 = i * 3
          const radius = Math.pow(Math.random(), 1.15) * RADIUS
          const branchAngle = ((i % BRANCHES) / BRANCHES) * Math.PI * 2
          const spinAngle = radius * SPIN

          const randomSign = () => (Math.random() < 0.5 ? 1 : -1)
          const randomX = Math.pow(Math.random(), RANDOMNESS_POWER) * randomSign() * RANDOMNESS * radius
          const randomY = Math.pow(Math.random(), RANDOMNESS_POWER) * randomSign() * RANDOMNESS * radius * 0.25
          const randomZ = Math.pow(Math.random(), RANDOMNESS_POWER) * randomSign() * RANDOMNESS * radius

          positions[i3] = Math.cos(branchAngle + spinAngle) * radius + randomX
          positions[i3 + 1] = randomY
          positions[i3 + 2] = Math.sin(branchAngle + spinAngle) * radius + randomZ

          const mixed = insideColor.clone()
          if (radius < RADIUS * 0.5) {
            mixed.lerp(midColor, radius / (RADIUS * 0.5))
          } else {
            mixed.copy(midColor).lerp(outsideColor, (radius - RADIUS * 0.5) / (RADIUS * 0.5))
          }
          colors[i3] = mixed.r
          colors[i3 + 1] = mixed.g
          colors[i3 + 2] = mixed.b

          scales[i] = Math.random() * 1.2 + 0.5
        }

        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3))
        geometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1))

        const material = new THREE.ShaderMaterial({
          vertexShader: VERTEX_SHADER,
          fragmentShader: FRAGMENT_SHADER,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uScroll: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
            uWaveAmp: { value: 0.28 },
            uRadius: { value: RADIUS },
            uOpacity: { value: 1 },
          },
        })

        const points = new THREE.Points(geometry, material)
        galaxy.add(points)

        const setSize = () => {
          const rect = container.getBoundingClientRect()
          const width = Math.max(1, Math.round(rect.width))
          const height = Math.max(1, Math.round(rect.height))
          renderer.setSize(width, height, false)
          camera.aspect = width / height
          camera.updateProjectionMatrix()

          const narrow = width < 1024
          galaxy.position.x = narrow ? 0 : 1.1
          galaxy.position.y = narrow ? -0.6 : -0.3
          camera.position.x = narrow ? 0 : 0.4
          material.uniforms.uOpacity.value = narrow ? 0.5 : 0.9
        }
        setSize()

        resizeObserver = new ResizeObserver(setSize)
        resizeObserver.observe(container)

        intersectionObserver = new IntersectionObserver(
          (entries) => {
            paused = !entries[0]?.isIntersecting
          },
          { threshold: 0.01 },
        )
        intersectionObserver.observe(container)

        const onVisibility = () => {
          paused = document.hidden
        }
        document.addEventListener("visibilitychange", onVisibility)

        const start = performance.now()
        const renderOnce = () => {
          const elapsed = prefersReducedMotion ? 0 : (performance.now() - start) / 1000
          material.uniforms.uTime.value = elapsed
          material.uniforms.uScroll.value = scrollRef.current / Math.max(1, window.innerHeight) * (prefersReducedMotion ? 0.3 : 1)
          if (!prefersReducedMotion) galaxy.rotation.y = elapsed * 0.03
          renderer.render(scene, camera)
        }
        renderOnce()

        const loop = () => {
          if (disposed) return
          if (!paused) renderOnce()
          frameId = requestAnimationFrame(loop)
        }
        frameId = requestAnimationFrame(loop)

        innerCleanup = () => {
          document.removeEventListener("visibilitychange", onVisibility)
          resizeObserver?.disconnect()
          intersectionObserver?.disconnect()
          if (frameId !== null) cancelAnimationFrame(frameId)
          geometry.dispose()
          material.dispose()
          renderer.dispose()
        }
        if (disposed) innerCleanup()
      })
      .catch(() => setSupported(false))

    return () => {
      disposed = true
      innerCleanup?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div ref={containerRef} aria-hidden="true" className={className}>
      {supported ? (
        <motion.canvas
          ref={canvasRef}
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
          className="h-full w-full"
        />
      ) : (
        <div
          className="h-full w-full"
          style={{
            background:
              "radial-gradient(circle at 72% 40%, #fff2d9 0%, #ffb547 12%, #ff3d00 30%, #030302 60%, transparent 75%)",
          }}
        />
      )}
    </div>
  )
}
