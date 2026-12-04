import type { NextConfig } from "next";

/**
 * Content-Security-Policy, limited to the directives that are meaningful
 * without a per-request nonce.
 *
 * `script-src` and `style-src` are deliberately absent. Next inlines both its
 * bootstrap script and Tailwind's critical CSS, so constraining them means
 * either 'unsafe-inline' — which buys nothing — or threading a nonce through
 * the proxy and every rendered document. That is worth doing, but it is a
 * change with its own failure modes and does not belong bundled in with the
 * headers below.
 *
 * What is here still closes real gaps: the page cannot be framed, a form
 * cannot be redirected off-site, an injected <base> cannot repoint every
 * relative URL, and plugin content cannot be embedded at all.
 */
const CONTENT_SECURITY_POLICY = [
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
  // Belt and braces with frame-ancestors, which older browsers ignore.
  { key: 'X-Frame-Options', value: 'DENY' },
  // Stops a browser second-guessing a Content-Type we set deliberately —
  // notably on the object storage URLs and the watermark's image/jpeg.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Full URL to our own pages, bare origin to anyone else. Photo and profile
  // paths are not something to hand to every outbound link.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Nothing here uses these, and saying so stops an embedded third party from
  // asking on our behalf.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Production only. A browser applies HSTS to localhost too, so sending this
  // in development would pin http://localhost:3000 to https and break it —
  // and the header means nothing over plain HTTP anyway.
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
    : []),
];

/**
 * The bucket's public hostname, built the way src/lib/oss.ts builds the URLs
 * it stores: `<bucket>.<region>.aliyuncs.com`.
 *
 * It was a literal, so moving the bucket or pointing a staging copy at its own
 * would have had the image optimizer refuse every photo while uploads went on
 * succeeding. Next loads .env before it reads this file, so the variables are
 * there at build and at start. The literal stays as the fallback for a
 * checkout with no bucket configured.
 */
const OSS_HOSTNAME =
  process.env.ALIYUN_OSS_BUCKET && process.env.ALIYUN_OSS_REGION
    ? `${process.env.ALIYUN_OSS_BUCKET}.${process.env.ALIYUN_OSS_REGION}.aliyuncs.com`
    : 'avoidxray.oss-cn-hongkong.aliyuncs.com'

const nextConfig: NextConfig = {
  // Nothing needs to know which framework serves this, and naming it only
  // helps someone matching the site against framework-specific advisories.
  poweredByHeader: false,
  /**
   * The project root, stated rather than inferred.
   *
   * Turbopack walks up from the working directory looking for a lockfile, and
   * on this machine it found an unrelated pnpm-lock.yaml in the home directory
   * and warned that it was ignoring it. Whatever it settles on decides the
   * filesystem scope of the build, which is not something that should depend
   * on what happens to be sitting above the checkout.
   */
  turbopack: {
    root: __dirname,
  },
  images: {
    // Catalog images, avatars and archive photos only. Community photo files
    // are served as stored (src/lib/photoImage.ts): the optimizer keeps what
    // it makes for a year under the source's address, which would outlive a
    // photo being made private. Leaving their prefixes out also refuses any
    // copy it already holds, since the address is checked before the cache.
    remotePatterns: ['avatars', 'cameras', 'filmstocks', 'moderation', 'archive'].map(prefix => ({
      protocol: 'https' as const,
      hostname: OSS_HOSTNAME,
      pathname: `/${prefix}/**`,
    })),
    // Source images are content-addressed and never rewritten in place, so an
    // optimized variant stays valid indefinitely. The default TTL had the
    // optimizer re-encoding the same images every few hours (x-nextjs-cache:
    // STALE) and forced browsers to revalidate far more often than necessary.
    minimumCacheTTL: 31536000,
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }]
  },
  /**
   * The private library's addresses, kept working after it was removed (see
   * docs/community-reset.md). A photo opened in its viewer goes to the photo's
   * edit page, the uploader to /upload, and everything else to Your photos.
   * Matched here, before the proxy, so no address under /library is read as a
   * profile. The first match wins, so the photo rule comes before /library.
   */
  async redirects() {
    return [
      {
        source: '/library',
        has: [{ type: 'query', key: 'photo', value: '(?<photo>[A-Za-z0-9_-]+)' }],
        destination: '/photos/:photo/edit',
        permanent: true,
      },
      { source: '/library', destination: '/manage', permanent: true },
      { source: '/library/import', destination: '/upload', permanent: true },
      { source: '/library/:path*', destination: '/manage', permanent: true },
    ]
  },
};

export default nextConfig;
