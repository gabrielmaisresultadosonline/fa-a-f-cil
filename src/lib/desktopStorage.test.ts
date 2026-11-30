import { expect, it } from "vitest";
import { desktopStorageUrl } from "./desktopStorage";
it("arquivos assinados da VPS usam o domínio público, não localhost interno",()=>{
  expect(desktopStorageUrl("http://127.0.0.1:54321/storage/v1/object/upload/sign/customer-assets/private.mp4?token=capability","https://motionmro.com.br")).toBe("https://motionmro.com.br/storage/v1/object/upload/sign/customer-assets/private.mp4?token=capability");
});