/**
 * Canonical Phase 0 data contracts frozen for Phase 1–3 modules.
 * Aligned 1:1 with mathsnap_3.html runtime objects and .mathsnap.json v7 schema.
 */

/**
 * @typedef {'select' | 'math' | 'graph' | 'text' | 'pen' | 'eraser'} ToolType
 * @typedef {'clear' | 'white'} BgMode
 * @typedef {'white' | 'frosted' | 'transparent'} GraphBgStyle
 * @typedef {'2d' | '3d'} GraphDim
 */

/**
 * @typedef {Object} MathElement
 * @property {string} id
 * @property {'math'} type
 * @property {boolean} [visible]
 * @property {number} x
 * @property {number} y
 * @property {string} latex
 * @property {string} color
 * @property {number} fontSize
 * @property {BgMode} bgMode
 */

/**
 * @typedef {Object} TextElement
 * @property {string} id
 * @property {'text'} type
 * @property {boolean} [visible]
 * @property {number} x
 * @property {number} y
 * @property {number} [w]
 * @property {number} [h]
 * @property {string} text
 * @property {string} color
 * @property {number} fontSize
 * @property {string} fontFamily
 * @property {boolean} bold
 * @property {boolean} italic
 * @property {BgMode} bgMode
 */

/**
 * @typedef {Object} StrokeElement
 * @property {string} id
 * @property {'stroke'} type
 * @property {boolean} [visible]
 * @property {boolean} highlighter
 * @property {string} color
 * @property {number} width
 * @property {Array<{ x: number, y: number }>} points
 */

/**
 * @typedef {
 *   { id: string, kind: 'curve', expr: string, color: string, visible?: boolean } |
 *   { id: string, kind: 'parametric2d', xt: string, yt: string, tMin: number, tMax: number, color: string, visible?: boolean } |
 *   { id: string, kind: 'vector2d', x0: number, y0: number, x1: number, y1: number, label?: string, color: string, visible?: boolean } |
 *   { id: string, kind: 'point2d', x: number, y: number, label?: string, open?: boolean, color: string, visible?: boolean } |
 *   { id: string, kind: 'vector3d', x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, label?: string, color: string, visible?: boolean } |
 *   { id: string, kind: 'surface3d', expr: string, color: string, visible?: boolean } |
 *   { id: string, kind: 'plane3d', a: number, b: number, c: number, d: number, color: string, visible?: boolean } |
 *   { id: string, kind: 'curve3d', xt: string, yt: string, zt: string, tMin: number, tMax: number, color: string, visible?: boolean } |
 *   { id: string, kind: 'point3d', x: number, y: number, z: number, color: string, visible?: boolean }
 * } GraphPlotItem
 */

/**
 * @typedef {Object} GraphElement
 * @property {string} id
 * @property {'graph'} type
 * @property {boolean} [visible]
 * @property {GraphDim} dim
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {number} xMin
 * @property {number} xMax
 * @property {number} yMin
 * @property {number} yMax
 * @property {number} range
 * @property {number} azimuth
 * @property {number} elevation
 * @property {number} camDist
 * @property {boolean} showGrid
 * @property {boolean} showAxes
 * @property {boolean} [showAxisLabels]
 * @property {string} [xLabel]
 * @property {string} [yLabel]
 * @property {string} [zLabel]
 * @property {GraphBgStyle} bgStyle
 * @property {GraphPlotItem[]} items
 * @property {Array<Object>} calcOverlays   Reserved hook for Step 2 calculus overlays
 * @property {Array<Object>} vectorFields   Reserved hook for Step 3 vector calculus fields
 * @property {boolean} [_dirty]             Runtime cache invalidation flag (stripped on serialize)
 * @property {HTMLCanvasElement | null} [_cacheCanvas] Runtime offscreen bitmap (stripped on serialize)
 */

/**
 * @typedef {Object} ImageElement
 * @property {string} id
 * @property {'image'} type
 * @property {boolean} [visible]
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {number} aspectRatio
 * @property {number} [naturalWidth]
 * @property {number} [naturalHeight]
 * @property {string} src
 * @property {string} [name]
 * @property {'none' | 'frame'} [borderStyle]
 * @property {HTMLImageElement | null} [_img]
 */

/**
 * @typedef {MathElement | TextElement | StrokeElement | GraphElement | ImageElement} PageElement
 */

/**
 * @typedef {Object} Page
 * @property {string} id
 * @property {string} name
 * @property {number} width
 * @property {number} height
 * @property {string} bgDataUrl
 * @property {HTMLImageElement} img
 * @property {PageElement[]} elements
 * @property {PageElement[][]} history
 * @property {number} historyIndex
 */

export {};
