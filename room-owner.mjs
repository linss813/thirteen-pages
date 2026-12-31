import { readFileSync } from "node:fs";
import { homedir } from "node:os";
const dir = process.env.INK_ROOMS || homedir() + "/.config/inkleaf/rooms";
const id = process.argv[2]?.split("#room=").pop();
if (!/^[a-f0-9]{48}$/.test(id ?? "")) throw Error("请输入房间 ID 或原邀请链接");
const data = JSON.parse(readFileSync(dir + "/permissions.json", "utf8"));
if (!data[id]) throw Error("未找到该房间，请使用创建时的房间 ID");
console.error("请只在可信设备的「恢复管理权限」中输入，勿向他人分享。");
console.log(data[id].owner);
