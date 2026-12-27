<script>
  import { onMount } from 'svelte'
  let visible = false
  function onScroll() {
    visible = window.scrollY > 900
  }
  function reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  function toTop() {
    window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }
  onMount(() => {
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  })
</script>

<button
  class="scroll-top"
  class:visible={visible}
  on:click={toTop}
  aria-label="Scroll to top"
  title="Scroll to top"
  tabindex={visible ? 0 : -1}
>↑</button>

<style>
  .scroll-top {
    position: fixed;
    z-index: 45;
    right: 20px;
    bottom: 24px;
    width: 44px;
    height: 44px;
    border: 1px solid var(--clr-border);
    border-radius: var(--r);
    background: var(--clr-bg);
    color: var(--clr-text);
    font-size: 19px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.15s;
  }
  .scroll-top:hover {
    border-color: var(--clr-text-muted);
    background: var(--clr-surface);
  }
  .scroll-top.visible {
    opacity: 1;
    pointer-events: auto;
  }
  @media (max-width: 720px) {
    .scroll-top {
      right: 14px;
      bottom: calc(78px + env(safe-area-inset-bottom, 0px));
    }
  }
</style>
