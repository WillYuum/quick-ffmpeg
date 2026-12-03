const { getVideoMetadata, getVideoBitrate } = require('./speedUtils');

const timelapseData = {
    codec: 'libx264',

    // 18 is very high quality. For WhatsApp sharing, 20–22 is usually enough.
    crf: 20,

    // Slower presets improve compression efficiency without directly
    // lowering the requested visual quality.
    preset: 'slow',

    // Broad compatibility with phones, browsers, and WhatsApp.
    pixelFormat: 'yuv420p',

    // Keep the source frame rate unless a specific frame rate is requested.
    preserveFrameRate: true,

    // Timelapses often have no useful audio.
    removeAudio: true,

    // Helps playback start sooner when streamed or downloaded.
    fastStart: true,

    // Prevent odd-numbered dimensions, which can break H.264 encoding.
    ensureEvenDimensions: true,

    // Allow automatic orientation correction based on metadata.
    autoRotate: true
};

/**
 * Converts a dimension to the nearest lower even number.
 *
 * @param {number} value
 * @returns {number}
 */
function makeEven(value) {
    return Math.max(2, Math.floor(Number(value) / 2) * 2);
}


/**
 * Builds a scale filter while preserving aspect ratio.
 *
 * The requested width and height are treated as maximum dimensions.
 * The result fits inside the requested size without stretching the video.
 *
 * @param {number} width
 * @param {number} height
 * @returns {string}
 */
function buildScaleFilter(width, height) {
    const safeWidth = makeEven(width);
    const safeHeight = makeEven(height);

    return [
        `scale=${safeWidth}:${safeHeight}`,
        'force_original_aspect_ratio=decrease',
        'force_divisible_by=2'
    ].join(':');
}

/**
 * Creates an optimized timelapse encode.
 *
 * @param {import('fluent-ffmpeg').FfmpegCommand} ffmpeg
 * @param {{
 *   width: number,
 *   height: number,
 *   crf?: number,
 *   preset?: string,
 *   codec?: 'libx264' | 'libx265',
 *   frameRate?: number,
 *   removeAudio?: boolean
 * }} actionParams
 *
 * @returns {Promise<import('fluent-ffmpeg').FfmpegCommand>}
 */
async function changeResolution(ffmpeg, actionParams) {
    if (!ffmpeg) {
        throw new TypeError('An FFmpeg command instance is required.');
    }

    const width = Number(actionParams?.width);
    const height = Number(actionParams?.height);

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
    ) {
        throw new TypeError(
            'actionParams.width and actionParams.height must be positive numbers.'
        );
    }

    const config = {
        ...timelapseData,
        ...actionParams
    };

    const crf = Number(config.crf);

    if (!Number.isInteger(crf) || crf < 0 || crf > 51) {
        throw new RangeError('CRF must be an integer between 0 and 51.');
    }

    const supportedCodecs = new Set(['libx264', 'libx265']);

    if (!supportedCodecs.has(config.codec)) {
        throw new RangeError(
            `Unsupported codec "${config.codec}". Use libx264 or libx265.`
        );
    }

    const outputOptions = [
        `-crf ${crf}`,
        `-preset ${config.preset}`,
        `-pix_fmt ${config.pixelFormat}`,
        '-movflags +faststart'
    ];

    // Strip metadata rotation after FFmpeg applies auto-rotation.
    if (config.autoRotate) {
        outputOptions.push('-metadata:s:v:0 rotate=0');
    }

    ffmpeg
        .videoCodec(config.codec)
        .videoFilters(buildScaleFilter(width, height))
        .outputOptions(outputOptions);

    if (config.frameRate) {
        const frameRate = Number(config.frameRate);

        if (!Number.isFinite(frameRate) || frameRate <= 0) {
            throw new RangeError('frameRate must be a positive number.');
        }

        ffmpeg.outputFPS(frameRate);
    }

    if (config.removeAudio) {
        ffmpeg.noAudio();
    } else {
        ffmpeg.audioCodec('aac').audioBitrate('128k');
    }

    return ffmpeg;
}


module.exports = changeResolution;