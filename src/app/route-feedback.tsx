import { PageFeedback } from '../components/ui/page-feedback';

export function RouteLoading() {
  return <PageFeedback role="status">正在打开异界天赋…</PageFeedback>;
}

export function RouteError() {
  return (
    <PageFeedback role="alert">
      <h1>异界天赋暂时无法打开</h1>
      <p>请检查网络连接后重新加载，已保存的存档不会因此清除。</p>
      <button type="button" onClick={() => window.location.reload()}>
        重新加载
      </button>
      <a href="/atlas/">返回目录</a>
    </PageFeedback>
  );
}

export function RouteNotFound() {
  return (
    <PageFeedback>
      <h1>没有找到这个页面</h1>
      <a href="/atlas/">异界天赋</a>
    </PageFeedback>
  );
}
