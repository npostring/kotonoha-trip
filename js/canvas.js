/**
 * Canvas constellation renderer, collision-avoidance layout, and particle effects.
 * Automatically pauses rendering while the browser tab is hidden.
 */

import { FONT_SERIF, RELATION_META } from './config.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

export function createCanvasStage(canvas) {
    const ctx = canvas.getContext('2d');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let focalNode = null;
    let orbitNodes = [];
    let ghostNodes = [];
    let ripples = [];
    let sparks = [];
    let ambientParticles = [];
    let hoveredNode = null;
    let isDiving = false;

    let mouseX = width / 2;
    let mouseY = height / 2;
    let parallaxX = 0;
    let parallaxY = 0;

    let lastTime = 0;
    let elapsedTime = 0;
    let paused = false;

    // Smoothly interpolate deep-sea ambient palette based on journey depth
    const DEPTH_THEMES = [
        { g1: [18, 108, 165], g2: [28, 72, 145],  baseA: [7, 25, 48],  baseB: [2, 8, 19] },
        { g1: [20, 82, 152],  g2: [58, 48, 138],  baseA: [6, 20, 44],  baseB: [2, 7, 18] },
        { g1: [54, 48, 148],  g2: [118, 46, 128], baseA: [14, 14, 42], baseB: [4, 5, 16] },
        { g1: [24, 118, 122], g2: [128, 52, 118], baseA: [8, 22, 38],  baseB: [2, 6, 15] }
    ];
    let targetDepth = 0;
    let currentDepth = 0;

    function lerpColor(c1, c2, t) {
        return [
            Math.round(c1[0] + (c2[0] - c1[0]) * t),
            Math.round(c1[1] + (c2[1] - c1[1]) * t),
            Math.round(c1[2] + (c2[2] - c1[2]) * t)
        ];
    }

    function getInterpolatedTheme() {
        const scaled = Math.min(DEPTH_THEMES.length - 1, Math.max(0, currentDepth / 4));
        const idx = Math.floor(scaled);
        const nextIdx = Math.min(DEPTH_THEMES.length - 1, idx + 1);
        const frac = scaled - idx;
        const a = DEPTH_THEMES[idx];
        const b = DEPTH_THEMES[nextIdx];
        return {
            g1: lerpColor(a.g1, b.g1, frac),
            g2: lerpColor(a.g2, b.g2, frac),
            baseA: lerpColor(a.baseA, b.baseA, frac),
            baseB: lerpColor(a.baseB, b.baseB, frac)
        };
    }

    const isCompactViewport = () => width < 640;

    class AmbientParticle {
        constructor() {
            this.reset(true);
        }
        reset(randomY = false) {
            this.x = Math.random() * width;
            this.y = randomY ? Math.random() * height : height + 10;
            this.depth = 0.25 + Math.random() * 0.75;
            this.radius = 0.6 + this.depth * 1.4;
            this.vy = -(0.08 + this.depth * 0.22);
            this.vx = (Math.random() - 0.5) * 0.08;
            this.alpha = 0.08 + this.depth * 0.22;
            this.phase = Math.random() * Math.PI * 2;
        }
        update(dt) {
            this.x += (this.vx + Math.sin(elapsedTime * 0.0007 + this.phase) * 0.06) * dt;
            this.y += this.vy * dt;
            if (this.y < -15) this.reset(false);
            if (this.x < -15) this.x = width + 15;
            if (this.x > width + 15) this.x = -15;
        }
        draw(c) {
            const px = this.x + parallaxX * this.depth * 18;
            const py = this.y + parallaxY * this.depth * 18;
            const twinkle = 0.65 + 0.35 * Math.sin(elapsedTime * 0.002 + this.phase);
            c.fillStyle = `rgba(170, 225, 255, ${this.alpha * twinkle})`;
            c.beginPath();
            c.arc(px, py, this.radius, 0, Math.PI * 2);
            c.fill();
        }
    }

    class Ripple {
        constructor(x, y, rgb = '126, 232, 255', maxRadius = 170) {
            this.x = x;
            this.y = y;
            this.rgb = rgb;
            this.radius = 8;
            this.maxRadius = maxRadius;
            this.opacity = 0.65;
            this.dead = false;
        }
        update(dt) {
            const speed = (this.maxRadius - this.radius) * 0.045 + 1.2;
            this.radius += speed * dt;
            this.opacity = Math.max(0, (1 - this.radius / this.maxRadius) * 0.65);
            if (this.radius >= this.maxRadius) this.dead = true;
        }
        draw(c) {
            if (this.dead || this.radius <= 0) return;
            c.save();
            c.beginPath();
            c.arc(this.x, this.y, Math.max(0.1, this.radius), 0, Math.PI * 2);
            c.strokeStyle = `rgba(${this.rgb}, ${Math.max(0, this.opacity)})`;
            c.lineWidth = 1.4;
            c.stroke();
            c.restore();
        }
    }

    class Spark {
        constructor(x, y, rgb) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 0.8 + Math.random() * 2.6;
            this.x = x;
            this.y = y;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed;
            this.rgb = rgb;
            this.radius = 1 + Math.random() * 1.8;
            this.life = 1;
            this.decay = 0.018 + Math.random() * 0.018;
            this.dead = false;
        }
        update(dt) {
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.vx *= Math.pow(0.96, dt);
            this.vy *= Math.pow(0.96, dt);
            this.life -= this.decay * dt;
            if (this.life <= 0) this.dead = true;
        }
        draw(c) {
            if (this.dead || this.life <= 0) return;
            const r = this.radius * this.life;
            if (r <= 0.05) return;
            c.fillStyle = `rgba(${this.rgb}, ${Math.max(0, this.life * 0.85)})`;
            c.beginPath();
            c.arc(this.x, this.y, r, 0, Math.PI * 2);
            c.fill();
        }
    }

    class WordNode {
        constructor({ title, word, meaning, rel = 'core', x, y, targetX, targetY, isFocal = false, delay = 0 }) {
            this.title = title || word;
            this.word = word;
            this.meaning = meaning || '';
            this.rel = rel;
            this.meta = RELATION_META[rel] || RELATION_META.core;
            this.x = x;
            this.y = y;
            this.targetX = targetX;
            this.targetY = targetY;
            this.isFocal = isFocal;

            this.delay = delay;
            this.opacity = isFocal ? 0.9 : 0;
            this.targetOpacity = 1;
            this.scale = isFocal ? 0.95 : 0.65;
            this.hoverAmount = 0;
            this.phase = Math.random() * Math.PI * 2;
            this.pulsePos = Math.random();
            this.pulseSpeed = 0.0022 + Math.random() * 0.0018;

            this.measure();
        }

        measure() {
            const compact = isCompactViewport();
            const fontSize = this.isFocal ? (compact ? 24 : 30) : (compact ? 14.5 : 17);
            this.fontSize = fontSize;
            ctx.save();
            ctx.font = `${this.isFocal ? 500 : 400} ${fontSize}px ${FONT_SERIF}`;
            const w = ctx.measureText(this.word).width;
            ctx.restore();
            this.textWidth = w;
            this.hitW = Math.max(w / 2 + (compact ? 15 : 18), compact ? 30 : 34);
            this.hitH = this.isFocal ? (compact ? 26 : 30) : 22;
        }

        update(dt) {
            if (this.delay > 0) {
                this.delay -= dt * 16.67;
                return;
            }
            const ease = this.isFocal ? 0.095 : 0.075;
            this.x += (this.targetX - this.x) * Math.min(1, ease * dt);
            this.y += (this.targetY - this.y) * Math.min(1, ease * dt);

            this.opacity += (this.targetOpacity - this.opacity) * Math.min(1, 0.08 * dt);
            const targetScale = this.isFocal ? 1 : (1 + this.hoverAmount * 0.14);
            this.scale += (targetScale - this.scale) * Math.min(1, 0.14 * dt);

            const isHovered = hoveredNode === this;
            this.hoverAmount += ((isHovered ? 1 : 0) - this.hoverAmount) * Math.min(1, 0.16 * dt);

            this.pulsePos = (this.pulsePos + this.pulseSpeed * dt) % 1;
        }

        getRenderPos() {
            const floatX = this.isFocal
                ? Math.sin(elapsedTime * 0.0008 + this.phase) * 2
                : Math.sin(elapsedTime * 0.0011 + this.phase) * 5;
            const floatY = this.isFocal
                ? Math.cos(elapsedTime * 0.0009 + this.phase) * 2.5
                : Math.cos(elapsedTime * 0.0013 + this.phase * 1.3) * 6;
            const pScale = this.isFocal ? 5 : 10;
            return {
                x: this.x + floatX + parallaxX * pScale,
                y: this.y + floatY + parallaxY * pScale
            };
        }

        drawLink(c, focalPos) {
            if (this.delay > 0 || this.opacity <= 0.02) return;
            const pos = this.getRenderPos();
            const isDimmed = hoveredNode && hoveredNode !== this;
            const highlight = this.hoverAmount;

            const midX = (focalPos.x + pos.x) / 2;
            const midY = (focalPos.y + pos.y) / 2;
            const dx = pos.x - focalPos.x;
            const dy = pos.y - focalPos.y;
            const bend = Math.sin(this.phase + elapsedTime * 0.0005) * 18;
            const len = Math.hypot(dx, dy) || 1;
            const ctrlX = midX + (-dy / len) * bend;
            const ctrlY = midY + (dx / len) * bend;

            const baseAlpha = isDimmed ? 0.09 : (0.28 + highlight * 0.5);
            const lineAlpha = baseAlpha * this.opacity;

            c.save();
            const grad = c.createLinearGradient(focalPos.x, focalPos.y, pos.x, pos.y);
            grad.addColorStop(0, `rgba(${this.meta.rgb}, ${lineAlpha * 0.35})`);
            grad.addColorStop(0.45, `rgba(${this.meta.rgb}, ${lineAlpha * 0.95})`);
            grad.addColorStop(1, `rgba(${this.meta.rgb}, ${lineAlpha})`);

            c.beginPath();
            c.moveTo(focalPos.x, focalPos.y);
            c.quadraticCurveTo(ctrlX, ctrlY, pos.x, pos.y);
            c.strokeStyle = grad;
            c.lineWidth = 1.2 + highlight * 1.4;
            c.stroke();

            const t = this.pulsePos;
            const inv = 1 - t;
            const px = inv * inv * focalPos.x + 2 * inv * t * ctrlX + t * t * pos.x;
            const py = inv * inv * focalPos.y + 2 * inv * t * ctrlY + t * t * pos.y;
            const pAlpha = Math.sin(t * Math.PI) * (isDimmed ? 0.18 : (0.72 + highlight * 0.28)) * this.opacity;

            c.fillStyle = `rgba(${this.meta.rgb}, ${pAlpha})`;
            c.beginPath();
            c.arc(px, py, 2 + highlight * 1.3, 0, Math.PI * 2);
            c.fill();
            c.restore();
        }

        draw(c) {
            if (this.delay > 0 || this.opacity <= 0.01) return;
            const pos = this.getRenderPos();

            c.save();
            c.translate(pos.x, pos.y);
            c.scale(this.scale, this.scale);
            if (this.isFocal) this.drawFocal(c);
            else this.drawOrbit(c);
            c.restore();
        }

        drawFocal(c) {
            const breathe = 0.5 + 0.5 * Math.sin(elapsedTime * 0.0018);
            const h = this.hoverAmount;

            const haloRadius = Math.max(85, this.textWidth * 0.95) + breathe * 14 + h * 16;
            const halo = c.createRadialGradient(0, 0, 6, 0, 0, haloRadius);
            halo.addColorStop(0, `rgba(126, 232, 255, ${(0.22 + h * 0.14) * this.opacity})`);
            halo.addColorStop(0.5, `rgba(56, 152, 224, ${(0.08 + h * 0.06) * this.opacity})`);
            halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
            c.fillStyle = halo;
            c.beginPath();
            c.arc(0, 0, haloRadius, 0, Math.PI * 2);
            c.fill();

            const ringR = Math.max(46, this.textWidth * 0.62 + 16);
            c.strokeStyle = `rgba(170, 232, 255, ${(0.18 + breathe * 0.1 + h * 0.38) * this.opacity})`;
            c.lineWidth = 1 + h * 0.6;
            c.beginPath();
            c.arc(0, 0, ringR, 0, Math.PI * 2);
            c.stroke();

            c.save();
            c.rotate(elapsedTime * (0.00025 + h * 0.0005));
            c.setLineDash([4, 10]);
            c.strokeStyle = `rgba(170, 232, 255, ${(0.14 + h * 0.28) * this.opacity})`;
            c.beginPath();
            c.arc(0, 0, ringR + 10, 0, Math.PI * 2);
            c.stroke();
            c.restore();

            if (isDiving) {
                const spin = elapsedTime * 0.0042;
                const arcR = ringR + 10;
                c.save();
                c.lineCap = 'round';
                c.strokeStyle = `rgba(126, 232, 255, ${0.78 * this.opacity})`;
                c.lineWidth = 2;
                c.shadowColor = 'rgba(126, 232, 255, 0.85)';
                c.shadowBlur = 12;
                c.beginPath();
                c.arc(0, 0, arcR, spin, spin + Math.PI * 0.65);
                c.stroke();

                c.strokeStyle = `rgba(255, 126, 182, ${0.45 * this.opacity})`;
                c.lineWidth = 1.4;
                c.beginPath();
                c.arc(0, 0, arcR + 6, -spin * 0.8, -spin * 0.8 + Math.PI * 0.45);
                c.stroke();
                c.restore();
            }

            c.globalAlpha = this.opacity;
            c.font = `500 ${this.fontSize || 30}px ${FONT_SERIF}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.shadowColor = 'rgba(126, 232, 255, 0.55)';
            c.shadowBlur = 22;
            c.fillStyle = '#ffffff';
            c.fillText(this.word, 0, 0);
        }

        drawOrbit(c) {
            const isDimmed = hoveredNode && hoveredNode !== this;
            const alpha = this.opacity * (isDimmed ? 0.3 : (0.92 + this.hoverAmount * 0.08));
            const h = this.hoverAmount;

            const auraR = Math.max(32, this.textWidth * 0.66) + h * 16;
            const aura = c.createRadialGradient(0, 0, 2, 0, 0, auraR);
            aura.addColorStop(0, `rgba(${this.meta.rgb}, ${(0.18 + h * 0.22) * alpha})`);
            aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
            c.fillStyle = aura;
            c.beginPath();
            c.arc(0, 0, auraR, 0, Math.PI * 2);
            c.fill();

            const compact = isCompactViewport();
            const padX = this.textWidth / 2 + (compact ? 14 : 16);
            const padY = compact ? 16 : 18;
            c.beginPath();
            drawRoundedRect(c, -padX, -padY, padX * 2, padY * 2, 999);
            c.fillStyle = `rgba(6, 18, 34, ${(0.56 + h * 0.28) * alpha})`;
            c.fill();
            c.fillStyle = `rgba(${this.meta.rgb}, ${(0.1 + h * 0.14) * alpha})`;
            c.fill();
            c.strokeStyle = `rgba(${this.meta.rgb}, ${(0.52 + h * 0.44) * alpha})`;
            c.lineWidth = 1.2 + h * 0.6;
            c.stroke();

            c.font = `400 ${this.fontSize || 17}px ${FONT_SERIF}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            if (h > 0.05) {
                c.shadowColor = `rgba(${this.meta.rgb}, ${0.7 * h})`;
                c.shadowBlur = 16 * h;
            }
            c.fillStyle = `rgba(244, 251, 255, ${alpha})`;
            c.fillText(this.word, 0, 0.5);
        }
    }

    class GhostNode {
        constructor(word, x, y, vx, vy, fontSize = 18, rgb = '175, 224, 255') {
            this.word = word;
            this.x = x;
            this.y = y;
            this.vx = vx;
            this.vy = vy;
            this.fontSize = fontSize;
            this.rgb = rgb;
            this.opacity = 0.75;
            this.scale = 1;
            this.dead = false;
        }
        update(dt) {
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.vx *= Math.pow(0.95, dt);
            this.vy *= Math.pow(0.95, dt);
            this.opacity -= 0.022 * dt;
            this.scale += 0.004 * dt;
            if (this.opacity <= 0) this.dead = true;
        }
        draw(c) {
            c.save();
            c.translate(this.x, this.y);
            c.scale(this.scale, this.scale);
            c.font = `400 ${this.fontSize}px ${FONT_SERIF}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = `rgba(${this.rgb}, ${Math.max(0, this.opacity)})`;
            c.fillText(this.word, 0, 0);
            c.restore();
        }
    }

    function ensureFontsForWords(words, focalWord = '') {
        if (!document.fonts || !document.fonts.load) return;
        const allText = Array.from(new Set(words.join(''))).join('');
        if (!allText) return;
        const tasks = [
            document.fonts.load(`400 17px "Noto Serif JP"`, allText)
        ];
        if (focalWord) {
            tasks.push(document.fonts.load(`500 30px "Noto Serif JP"`, focalWord));
        }
        Promise.allSettled(tasks).then(() => {
            if (focalNode) focalNode.measure();
            orbitNodes.forEach(n => n.measure());
        });
    }

    function getCenter() {
        const topSafe = width < 900 ? 162 : 128;
        const bottomSafe = width < 900 ? 142 : 128;
        return {
            cx: width / 2,
            cy: topSafe + (height - topSafe - bottomSafe) * 0.48,
            topSafe,
            bottomSafe
        };
    }

    function layoutOrbitNodes(items, originX, originY) {
        const { cx, cy, topSafe, bottomSafe } = getCenter();
        const availW = Math.max(280, width - 120);
        const availH = Math.max(240, height - topSafe - bottomSafe - 40);
        const baseRx = Math.min(availW * 0.42, 430);
        const maxRy = height > width ? 330 : 275;
        const baseRy = Math.min(availH * 0.46, maxRy);

        const count = items.length;
        const startAngle = -Math.PI / 2 + (Math.random() - 0.5) * 0.4;

        const nodes = items.map((item, idx) => {
            const angle = startAngle + (idx / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
            const ringFactor = (RELATION_META[item.rel]?.ring || 0.92) * (0.86 + (idx % 2) * 0.18);
            const tx = cx + Math.cos(angle) * baseRx * ringFactor;
            const ty = cy + Math.sin(angle) * baseRy * ringFactor;

            return new WordNode({
                title: item.title,
                word: item.word,
                meaning: item.meaning,
                rel: item.rel,
                x: originX,
                y: originY,
                targetX: tx,
                targetY: ty,
                isFocal: false,
                delay: 35 + idx * 24
            });
        });

        const minY = topSafe + 24;
        const maxY = height - bottomSafe - 24;

        for (let iter = 0; iter < 48; iter++) {
            for (const n of nodes) {
                const dx = n.targetX - cx;
                const dy = n.targetY - cy;
                const dist = Math.hypot(dx, dy) || 1;
                const minCenterDist = Math.min(baseRx, baseRy) * 0.52 + n.hitW * 0.42;
                if (dist < minCenterDist) {
                    const push = (minCenterDist - dist) * 0.35;
                    n.targetX += (dx / dist) * push;
                    n.targetY += (dy / dist) * push;
                }
            }

            for (let i = 0; i < nodes.length; i++) {
                for (let j = i + 1; j < nodes.length; j++) {
                    const a = nodes[i];
                    const b = nodes[j];
                    const overlapX = (a.hitW + b.hitW + 16) - Math.abs(a.targetX - b.targetX);
                    const overlapY = (a.hitH + b.hitH + 14) - Math.abs(a.targetY - b.targetY);
                    if (overlapX > 0 && overlapY > 0) {
                        const dx = (a.targetX - b.targetX) || (Math.random() - 0.5);
                        const dy = (a.targetY - b.targetY) || (Math.random() - 0.5);
                        const dist = Math.hypot(dx, dy) || 1;
                        const push = Math.min(overlapX, overlapY) * 0.45;
                        a.targetX += (dx / dist) * push;
                        a.targetY += (dy / dist) * push;
                        b.targetX -= (dx / dist) * push;
                        b.targetY -= (dy / dist) * push;
                    }
                }
            }

            for (const n of nodes) {
                const halfW = n.hitW + 12;
                n.targetX = Math.max(halfW + 16, Math.min(width - halfW - 16, n.targetX));
                n.targetY = Math.max(minY, Math.min(maxY, n.targetY));
            }
        }

        return nodes;
    }

    function transitionOutOldNodes(cx, cy, startX, startY, fromNode) {
        const dirX = fromNode ? (cx - startX) : 0;
        const dirY = fromNode ? (cy - startY) : 0;
        const dirLen = Math.hypot(dirX, dirY) || 1;

        if (focalNode) {
            const fPos = focalNode.getRenderPos();
            ghostNodes.push(new GhostNode(
                focalNode.word,
                fPos.x,
                fPos.y,
                (dirX / dirLen) * 2.4,
                (dirY / dirLen) * 2.4,
                26,
                '170, 232, 255'
            ));
        }

        for (const n of orbitNodes) {
            if (fromNode && n === fromNode) continue;
            const nPos = n.getRenderPos();
            const outX = nPos.x - cx;
            const outY = nPos.y - cy;
            const outLen = Math.hypot(outX, outY) || 1;
            ghostNodes.push(new GhostNode(
                n.word,
                nPos.x,
                nPos.y,
                (outX / outLen) * 1.4,
                (outY / outLen) * 1.4,
                16,
                n.meta.rgb
            ));
        }
    }

    function drawAmbientGlow(c) {
        const theme = getInterpolatedTheme();
        const bgGrad = c.createRadialGradient(width * 0.5, height * 0.52, 0, width * 0.5, height * 0.52, Math.max(width, height) * 0.72);
        bgGrad.addColorStop(0, `rgb(${theme.baseA.join(',')})`);
        bgGrad.addColorStop(1, `rgb(${theme.baseB.join(',')})`);
        c.fillStyle = bgGrad;
        c.fillRect(0, 0, width, height);

        const t = elapsedTime * 0.00035;
        const x1 = width * (0.35 + 0.12 * Math.sin(t));
        const y1 = height * (0.28 + 0.08 * Math.cos(t * 0.8));
        const g1 = c.createRadialGradient(x1, y1, 0, x1, y1, width * 0.48);
        g1.addColorStop(0, `rgba(${theme.g1.join(',')}, 0.16)`);
        g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
        c.fillStyle = g1;
        c.fillRect(0, 0, width, height);

        const x2 = width * (0.68 + 0.1 * Math.cos(t * 0.7));
        const y2 = height * (0.65 + 0.08 * Math.sin(t * 1.1));
        const g2 = c.createRadialGradient(x2, y2, 0, x2, y2, width * 0.44);
        g2.addColorStop(0, `rgba(${theme.g2.join(',')}, 0.13)`);
        g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
        c.fillStyle = g2;
        c.fillRect(0, 0, width, height);
    }

    function loop(timestamp) {
        requestAnimationFrame(loop);
        if (paused) return;

        if (!lastTime) lastTime = timestamp;
        const dt = Math.min(2.2, Math.max(0, (timestamp - lastTime) / 16.67));
        lastTime = timestamp;
        elapsedTime = timestamp;

        currentDepth += (targetDepth - currentDepth) * Math.min(1, 0.02 * dt);

        const targetPx = (mouseX / Math.max(1, width) - 0.5) * -1;
        const targetPy = (mouseY / Math.max(1, height) - 0.5) * -1;
        parallaxX += (targetPx - parallaxX) * 0.04 * dt;
        parallaxY += (targetPy - parallaxY) * 0.04 * dt;

        ctx.clearRect(0, 0, width, height);
        drawAmbientGlow(ctx);

        for (const p of ambientParticles) {
            p.update(dt);
            p.draw(ctx);
        }

        for (let i = ripples.length - 1; i >= 0; i--) {
            ripples[i].update(dt);
            if (ripples[i].dead) {
                ripples.splice(i, 1);
                continue;
            }
            ripples[i].draw(ctx);
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
            sparks[i].update(dt);
            if (sparks[i].dead) {
                sparks.splice(i, 1);
                continue;
            }
            sparks[i].draw(ctx);
        }

        for (let i = ghostNodes.length - 1; i >= 0; i--) {
            ghostNodes[i].update(dt);
            if (ghostNodes[i].dead) {
                ghostNodes.splice(i, 1);
                continue;
            }
            ghostNodes[i].draw(ctx);
        }

        if (focalNode) {
            focalNode.update(dt);
            const focalPos = focalNode.getRenderPos();

            for (const n of orbitNodes) {
                n.update(dt);
                n.drawLink(ctx, focalPos);
            }

            for (const n of orbitNodes) {
                if (n !== hoveredNode) n.draw(ctx);
            }
            if (hoveredNode && !hoveredNode.isFocal) {
                hoveredNode.draw(ctx);
            }

            focalNode.draw(ctx);
        }
    }

    function resize() {
        const prevWidth = width;
        const prevHeight = height;
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        const nextWidth = window.innerWidth;
        const nextHeight = window.innerHeight;
        const targetCanvasW = Math.floor(nextWidth * nextDpr);
        const targetCanvasH = Math.floor(nextHeight * nextDpr);

        // Skip buffer reallocation and re-layout when neither viewport nor DPR changed
        if (
            prevWidth === nextWidth &&
            prevHeight === nextHeight &&
            dpr === nextDpr &&
            canvas.width === targetCanvasW &&
            canvas.height === targetCanvasH
        ) {
            return;
        }

        dpr = nextDpr;
        width = nextWidth;
        height = nextHeight;
        canvas.width = targetCanvasW;
        canvas.height = targetCanvasH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (prevWidth === width && prevHeight === height) return;

        if (focalNode) {
            const { cx, cy } = getCenter();
            focalNode.measure();
            focalNode.targetX = cx;
            focalNode.targetY = cy;
            if (orbitNodes.length > 0) {
                orbitNodes.forEach(n => n.measure());
                const items = orbitNodes.map(n => ({
                    title: n.title,
                    word: n.word,
                    meaning: n.meaning,
                    rel: n.rel
                }));
                const laidOut = layoutOrbitNodes(items, cx, cy);
                orbitNodes.forEach((n, i) => {
                    if (laidOut[i]) {
                        n.targetX = laidOut[i].targetX;
                        n.targetY = laidOut[i].targetY;
                    }
                });
            }
        }
    }

    function findOrbitNodeAt(x, y) {
        for (let i = orbitNodes.length - 1; i >= 0; i--) {
            const n = orbitNodes[i];
            if (n.delay > 0 || n.opacity < 0.35) continue;
            const pos = n.getRenderPos();
            if (Math.abs(x - pos.x) <= n.hitW && Math.abs(y - pos.y) <= n.hitH) {
                return n;
            }
        }
        return null;
    }

    function findFocalNodeAt(x, y) {
        if (!focalNode || isDiving) return null;
        const pos = focalNode.getRenderPos();
        const ringR = Math.max(46, focalNode.textWidth * 0.62 + 16);
        return Math.hypot(x - pos.x, y - pos.y) <= ringR ? focalNode : null;
    }

    function start() {
        resize();
        for (let i = 0; i < 85; i++) {
            ambientParticles.push(new AmbientParticle());
        }
        document.addEventListener('visibilitychange', () => {
            paused = document.hidden;
            if (!paused) lastTime = 0;
        });
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => {
                if (focalNode) focalNode.measure();
                orbitNodes.forEach(n => n.measure());
            });
        }
        requestAnimationFrame(loop);
    }

    return {
        start,
        resize,
        findOrbitNodeAt,
        findFocalNodeAt,
        getTargetCount: () => (width < 520 ? 12 : (width < 760 ? 13 : (width < 1100 ? 14 : 16))),
        getViewportSize: () => ({ width, height }),
        setPointer: (x, y) => { mouseX = x; mouseY = y; },
        getFocalNode: () => focalNode,
        getOrbitTitles: () => new Set(orbitNodes.map(n => n.title)),
        getHoveredNode: () => hoveredNode,
        setHoveredNode: (node) => { hoveredNode = node; },
        setDiving: (v) => { isDiving = Boolean(v); },
        setDepth: (depth) => { targetDepth = Math.max(0, depth); },
        spawnRipple: (x, y, rgb = '126, 232, 255', maxR = 110) => {
            ripples.push(new Ripple(x, y, rgb, maxR));
        },
        reshuffleOrbits: (items) => {
            if (!focalNode) return [];
            const { cx, cy } = getCenter();
            for (const n of orbitNodes) {
                const nPos = n.getRenderPos();
                const outX = nPos.x - cx;
                const outY = nPos.y - cy;
                const outLen = Math.hypot(outX, outY) || 1;
                ghostNodes.push(new GhostNode(
                    n.word, nPos.x, nPos.y,
                    (outX / outLen) * 1.4, (outY / outLen) * 1.4,
                    16, n.meta.rgb
                ));
            }
            orbitNodes = layoutOrbitNodes(items, cx, cy);
            hoveredNode = null;
            ensureFontsForWords([focalNode.word, ...items.map(i => i.word)], focalNode.word);
            ripples.push(new Ripple(cx, cy, '126, 232, 255', 220));
            for (let i = 0; i < 12; i++) {
                sparks.push(new Spark(cx, cy, '126, 232, 255'));
            }
            return orbitNodes;
        },
        captureSnapshot: () => {
            if (!focalNode) return null;
            return {
                focal: {
                    title: focalNode.title,
                    word: focalNode.word,
                    meaning: focalNode.meaning
                },
                orbits: orbitNodes.map(n => ({
                    title: n.title,
                    word: n.word,
                    meaning: n.meaning,
                    rel: n.rel
                }))
            };
        },
        beginTransition: ({ title, word, meaning, fromNode = null }) => {
            const { cx, cy } = getCenter();
            const startX = fromNode ? fromNode.getRenderPos().x : cx;
            const startY = fromNode ? fromNode.getRenderPos().y : cy;
            const accentRgb = fromNode ? fromNode.meta.rgb : '126, 232, 255';

            isDiving = true;
            transitionOutOldNodes(cx, cy, startX, startY, fromNode);
            focalNode = new WordNode({
                title,
                word,
                meaning,
                x: startX,
                y: startY,
                targetX: cx,
                targetY: cy,
                isFocal: true
            });
            orbitNodes = [];
            hoveredNode = null;

            ripples.push(new Ripple(startX, startY, accentRgb, 190));
            for (let i = 0; i < 14; i++) {
                sparks.push(new Spark(startX, startY, accentRgb));
            }
            ensureFontsForWords([word], word);
        },
        completeTransition: ({ title, word, meaning, items }) => {
            const { cx, cy } = getCenter();
            isDiving = false;
            if (focalNode) {
                focalNode.title = title;
                focalNode.word = word;
                focalNode.meaning = meaning;
                focalNode.measure();
            } else {
                focalNode = new WordNode({
                    title, word, meaning, x: cx, y: cy, targetX: cx, targetY: cy, isFocal: true
                });
            }
            orbitNodes = layoutOrbitNodes(items, cx, cy);
            ensureFontsForWords([word, ...items.map(i => i.word)], word);
            ripples.push(new Ripple(cx, cy, '126, 232, 255', 230));
            return orbitNodes;
        },
        restoreSnapshot: (snapshot) => {
            isDiving = false;
            if (!snapshot) return;
            const { cx, cy } = getCenter();
            focalNode = new WordNode({
                title: snapshot.focal.title,
                word: snapshot.focal.word,
                meaning: snapshot.focal.meaning,
                x: cx,
                y: cy,
                targetX: cx,
                targetY: cy,
                isFocal: true
            });
            orbitNodes = layoutOrbitNodes(snapshot.orbits, cx, cy);
            hoveredNode = null;
        }
    };
}
