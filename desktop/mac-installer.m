#import <Cocoa/Cocoa.h>

static NSString *const TPInstallerDomain = @"com.linss813.thirteenpages.installer";

@interface SetupController : NSObject <NSApplicationDelegate>
@property(nonatomic, strong) NSWindow *window;
@property(nonatomic, strong) NSProgressIndicator *spinner;
@property(nonatomic, strong) NSTextField *statusLabel;
@property(nonatomic, strong) NSTextField *destinationLabel;
@property(nonatomic, strong) NSButton *primaryButton;
@property(nonatomic, strong) NSButton *secondaryButton;
@property(nonatomic, assign) BOOL busy;
@end

@implementation SetupController

- (BOOL)isPortable {
  return [[NSBundle.mainBundle objectForInfoDictionaryKey:@"TPChannel"] isEqualToString:@"portable"];
}

- (NSString *)version {
  return [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"] ?: @"";
}

- (NSURL *)payloadURL {
  return [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"payload.tar.xz"];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
  return YES;
}

- (NSTextField *)labelWithText:(NSString *)text
                          size:(CGFloat)size
                        weight:(NSFontWeight)weight
                         color:(NSColor *)color {
  NSTextField *field = [NSTextField wrappingLabelWithString:text];
  field.font = [NSFont systemFontOfSize:size weight:weight];
  field.textColor = color;
  field.selectable = NO;
  field.editable = NO;
  field.drawsBackground = NO;
  return field;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
  // Release checks exercise the real payload and destination code without
  // replacing an application installed by the user.
  NSString *target = NSProcessInfo.processInfo.environment[@"INK_SETUP_TEST_TARGET"];
  if (target.length > 0) {
    [self installTo:[NSURL fileURLWithPath:target isDirectory:YES] launch:NO automated:YES];
    return;
  }
  [self buildWindow];
  [NSApp activateIgnoringOtherApps:YES];
}

- (void)buildWindow {
  CGFloat width = 548;
  CGFloat height = 382;
  NSWindow *panel = [[NSWindow alloc]
      initWithContentRect:NSMakeRect(0, 0, width, height)
                styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                          NSWindowStyleMaskMiniaturizable
                  backing:NSBackingStoreBuffered
                    defer:NO];
  panel.title = self.isPortable ? @"十三页 · 便携版" : @"安装十三页";
  panel.releasedWhenClosed = NO;
  panel.backgroundColor = NSColor.windowBackgroundColor;
  [panel center];
  NSView *content = panel.contentView;

  NSImageView *icon = [[NSImageView alloc] initWithFrame:NSMakeRect(40, 284, 68, 68)];
  icon.image = NSApp.applicationIconImage;
  icon.imageScaling = NSImageScaleProportionallyUpOrDown;
  [content addSubview:icon];

  NSTextField *title = [self labelWithText:(self.isPortable
      ? [NSString stringWithFormat:@"十三页 v%@ 便携版", self.version]
      : [NSString stringWithFormat:@"安装十三页 v%@", self.version])
                                    size:24
                                  weight:NSFontWeightBold
                                   color:NSColor.labelColor];
  title.frame = NSMakeRect(130, 316, 380, 32);
  [content addSubview:title];

  NSTextField *subtitle = [self labelWithText:(self.isPortable
      ? @"选择一个文件夹，将应用解压到那里。文档与账号数据保存在应用旁。"
      : @"将应用安装到「应用程序」，保留已有的文档、账号和登录状态。")
                                       size:13
                                     weight:NSFontWeightRegular
                                      color:NSColor.secondaryLabelColor];
  subtitle.frame = NSMakeRect(130, 263, 374, 42);
  [content addSubview:subtitle];

  NSBox *divider = [[NSBox alloc] initWithFrame:NSMakeRect(40, 243, 468, 1)];
  divider.boxType = NSBoxSeparator;
  [content addSubview:divider];

  NSTextField *destination = [self labelWithText:(self.isPortable
      ? @"尚未选择解压位置"
      : [@"安装位置：" stringByAppendingString:self.defaultInstallDirectory.path])
                                         size:13
                                       weight:NSFontWeightMedium
                                        color:NSColor.labelColor];
  destination.lineBreakMode = NSLineBreakByTruncatingMiddle;
  destination.maximumNumberOfLines = 1;
  destination.frame = NSMakeRect(40, 209, 468, 20);
  self.destinationLabel = destination;
  [content addSubview:destination];

  NSProgressIndicator *progress = [[NSProgressIndicator alloc]
      initWithFrame:NSMakeRect(40, 172, 18, 18)];
  progress.style = NSProgressIndicatorStyleSpinning;
  progress.controlSize = NSControlSizeSmall;
  progress.displayedWhenStopped = NO;
  progress.hidden = YES;
  self.spinner = progress;
  [content addSubview:progress];

  NSTextField *status = [self labelWithText:(self.isPortable
      ? @"点击右侧按钮选择文件夹，即可完成解压。"
      : @"准备就绪，点击即可安装。")
                                   size:13
                                 weight:NSFontWeightRegular
                                  color:NSColor.secondaryLabelColor];
  status.lineBreakMode = NSLineBreakByTruncatingMiddle;
  status.maximumNumberOfLines = 1;
  status.frame = NSMakeRect(66, 169, 442, 24);
  self.statusLabel = status;
  [content addSubview:status];

  NSButton *primary = [NSButton buttonWithTitle:(self.isPortable
      ? @"选择文件夹并解压…"
      : @"安装到「应用程序」")
                                              target:self
                                              action:@selector(primaryAction)];
  primary.frame = NSMakeRect(40, 110, 300, 38);
  primary.bezelStyle = NSBezelStyleRounded;
  primary.controlSize = NSControlSizeLarge;
  primary.font = [NSFont systemFontOfSize:14 weight:NSFontWeightMedium];
  primary.keyEquivalent = @"\r";
  self.primaryButton = primary;
  [content addSubview:primary];

  NSButton *secondary = [NSButton buttonWithTitle:(self.isPortable ? @"退出" : @"选择其他位置…")
                                            target:self
                                            action:(self.isPortable ? @selector(quitSetup)
                                                                    : @selector(chooseFolder))];
  secondary.frame = NSMakeRect(352, 110, 156, 38);
  secondary.bezelStyle = NSBezelStyleRounded;
  secondary.controlSize = NSControlSizeLarge;
  secondary.font = [NSFont systemFontOfSize:14];
  self.secondaryButton = secondary;
  [content addSubview:secondary];

  NSTextField *note = [self labelWithText:(self.isPortable
      ? @"应用使用临时签名，尚未经过 Apple 公证。解压后如被系统拦截，请在访达中右键选择「打开」。"
      : @"不会删除已有文档或账号。应用使用临时签名，尚未经过 Apple 公证；首次打开如被系统拦截，请在访达中右键选择「打开」。")
                                  size:11.5
                                weight:NSFontWeightRegular
                                 color:NSColor.tertiaryLabelColor];
  note.frame = NSMakeRect(40, 42, 468, 48);
  [content addSubview:note];

  self.window = panel;
  [panel makeKeyAndOrderFront:nil];
}

- (NSURL *)defaultInstallDirectory {
  NSFileManager *fm = NSFileManager.defaultManager;
  NSURL *applications = [NSURL fileURLWithPath:@"/Applications" isDirectory:YES];
  if ([fm isWritableFileAtPath:applications.path]) return applications;
  return [fm.homeDirectoryForCurrentUser URLByAppendingPathComponent:@"Applications"
                                                       isDirectory:YES];
}

- (void)quitSetup {
  [NSApp terminate:nil];
}

- (void)primaryAction {
  if (self.busy) return;
  if (self.isPortable) {
    [self chooseFolder];
    return;
  }
  NSURL *applications = [self defaultInstallDirectory];
  if (![NSFileManager.defaultManager fileExistsAtPath:applications.path])
    [NSFileManager.defaultManager createDirectoryAtURL:applications
                           withIntermediateDirectories:YES
                                            attributes:nil
                                                 error:NULL];
  [self installTo:applications launch:YES automated:NO];
}

- (void)chooseFolder {
  if (self.busy) return;
  NSOpenPanel *picker = [NSOpenPanel openPanel];
  picker.title = self.isPortable ? @"选择解压位置" : @"选择安装位置";
  picker.message = self.isPortable
      ? @"十三页将解压到所选文件夹中的「Thirteen Pages.app」。"
      : @"十三页将安装到所选文件夹中的「Thirteen Pages.app」。";
  picker.prompt = self.isPortable ? @"解压到这里" : @"安装到这里";
  picker.canChooseFiles = NO;
  picker.canChooseDirectories = YES;
  picker.canCreateDirectories = YES;
  picker.allowsMultipleSelection = NO;
  [picker beginWithCompletionHandler:^(NSModalResponse response) {
    if (response == NSModalResponseOK && picker.URL)
      [self installTo:picker.URL launch:YES automated:NO];
  }];
}

- (BOOL)targetIsRunning {
  for (NSRunningApplication *application in NSWorkspace.sharedWorkspace.runningApplications)
    if ([application.bundleIdentifier isEqualToString:TPInstallerDomain] &&
        !application.terminated)
      return YES;
  return NO;
}

- (void)setBusy:(BOOL)value status:(NSString *)status {
  self.busy = value;
  dispatch_async(dispatch_get_main_queue(), ^{
    self.primaryButton.enabled = !value;
    self.secondaryButton.enabled = !value;
    self.statusLabel.stringValue = status;
    if (value) {
      self.spinner.hidden = NO;
      [self.spinner startAnimation:nil];
    } else {
      [self.spinner stopAnimation:nil];
      self.spinner.hidden = YES;
    }
  });
}

- (NSError *)failure:(NSString *)message {
  return [NSError errorWithDomain:TPInstallerDomain
                             code:1
                         userInfo:@{NSLocalizedDescriptionKey : message}];
}

- (void)installTo:(NSURL *)directory launch:(BOOL)launch automated:(BOOL)automated {
  if (!automated && [self targetIsRunning]) {
    [self presentError:@"请先退出正在运行的十三页，再重新打开安装程序。已有文档和登录状态不会受到影响。"];
    return;
  }
  if (![NSFileManager.defaultManager fileExistsAtPath:self.payloadURL.path]) {
    [self failed:@"安装包内缺少应用数据，请重新下载。" automated:automated];
    return;
  }
  [self setBusy:YES status:(self.isPortable ? @"正在解压应用…" : @"正在安装，请稍候…")];
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    @autoreleasepool {
      NSError *error = nil;
      NSURL *installed = [self extractAndInstallToURL:directory error:&error];
      if (!installed) {
        NSString *message = error.localizedDescription ?: @"安装失败";
        if (automated) {
          fprintf(stderr, "INK_SETUP_FAILED %s\n", message.UTF8String);
          fflush(stderr);
          exit(1);
        }
        dispatch_async(dispatch_get_main_queue(), ^{
          [self failed:message automated:NO];
        });
        return;
      }
      if (automated) {
        printf("INK_SETUP_OK %s\n", installed.path.UTF8String);
        fflush(stdout);
        exit(0);
      }
      dispatch_async(dispatch_get_main_queue(), ^{
        [self complete:installed launch:launch];
      });
    }
  });
}

- (NSURL *)extractAndInstallToURL:(NSURL *)directory error:(NSError **)error {
  NSFileManager *fm = NSFileManager.defaultManager;
  BOOL isDirectory = NO;
  if (![fm fileExistsAtPath:directory.path isDirectory:&isDirectory] || !isDirectory ||
      ![fm isWritableFileAtPath:directory.path]) {
    if (error) *error = [self failure:@"所选位置不存在或不可写，请选择其他文件夹。"];
    return nil;
  }
  NSString *staging = [NSTemporaryDirectory()
      stringByAppendingPathComponent:[@"thirteen-pages-setup-" stringByAppendingString:NSUUID.UUID.UUIDString]];
  if (![fm createDirectoryAtPath:staging
      withIntermediateDirectories:YES
                       attributes:@{NSFilePosixPermissions : @0700}
                            error:error])
    return nil;
  @try {
    NSTask *tar = [NSTask new];
    tar.executableURL = [NSURL fileURLWithPath:@"/usr/bin/tar"];
    tar.arguments = @[ @"-xJf", self.payloadURL.path, @"-C", staging ];
    NSPipe *diagnostics = [NSPipe pipe];
    tar.standardOutput = [NSFileHandle fileHandleWithNullDevice];
    tar.standardError = diagnostics;
    NSError *launchError = nil;
    if (![tar launchAndReturnError:&launchError]) {
      if (error) *error = [self failure:[NSString stringWithFormat:@"无法启动解压程序：%@",
                                                                   launchError.localizedDescription]];
      return nil;
    }
    [tar waitUntilExit];
    if (tar.terminationStatus != 0) {
      NSData *data = [diagnostics.fileHandleForReading readDataToEndOfFile];
      NSString *detail = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"";
      if (error)
        *error = [self failure:[NSString stringWithFormat:@"解压应用失败（tar 退出码 %d）。\n%@",
                                                          tar.terminationStatus, detail]];
      return nil;
    }
    NSString *extractedPath = [staging stringByAppendingPathComponent:@"Thirteen Pages.app"];
    if (![fm fileExistsAtPath:extractedPath]) {
      if (error) *error = [self failure:@"解压后的应用不完整，请重新下载安装包。"];
      return nil;
    }
    NSURL *extracted = [NSURL fileURLWithPath:extractedPath isDirectory:YES];
    NSURL *destination = [directory URLByAppendingPathComponent:@"Thirteen Pages.app"
                                                    isDirectory:YES];
    NSURL *previous = nil;
    if ([fm fileExistsAtPath:destination.path]) {
      NSError *trashError = nil;
      if (![fm trashItemAtURL:destination resultingItemURL:&previous error:&trashError]) {
        if (error)
          *error = [self failure:[NSString stringWithFormat:@"无法替换原有应用：%@",
                                                             trashError.localizedDescription]];
        return nil;
      }
    }
    NSError *moveError = nil;
    if (![fm moveItemAtURL:extracted toURL:destination error:&moveError]) {
      if (previous) [fm moveItemAtURL:previous toURL:destination error:nil];
      if (error)
        *error = [self failure:[NSString stringWithFormat:@"无法写入所选文件夹：%@",
                                                           moveError.localizedDescription ?: @"未知错误"]];
      return nil;
    }
    NSTask *xattr = [NSTask new];
    xattr.executableURL = [NSURL fileURLWithPath:@"/usr/bin/xattr"];
    xattr.arguments = @[ @"-dr", @"com.apple.quarantine", destination.path ];
    xattr.standardOutput = [NSFileHandle fileHandleWithNullDevice];
    xattr.standardError = [NSFileHandle fileHandleWithNullDevice];
    @try {
      [xattr launch];
      [xattr waitUntilExit];
    } @catch (__unused NSException *exception) {
    }
    return destination;
  } @finally {
    [fm removeItemAtPath:staging error:nil];
  }
}

- (void)complete:(NSURL *)destination launch:(BOOL)launch {
  [self setBusy:NO status:(self.isPortable ? @"已解压完成。" : @"安装完成。")];
  self.destinationLabel.stringValue = destination.URLByDeletingLastPathComponent.path;
  NSAlert *alert = [NSAlert new];
  alert.alertStyle = NSAlertStyleInformational;
  alert.messageText = self.isPortable ? @"十三页已解压" : @"十三页已安装";
  alert.informativeText = [destination.path stringByAppendingString:
      (self.isPortable
           ? @"\n\n文档、账号和登录状态会保存在应用旁的 ThirteenPagesData 文件夹中。"
           : @"\n\n已有文档、账号和登录状态保存在应用数据目录，不会因替换应用而删除。")];
  [alert addButtonWithTitle:(launch ? @"打开十三页" : @"完成")];
  [alert addButtonWithTitle:@"完成"];
  NSModalResponse response = [alert runModal];
  if (launch && response == NSAlertFirstButtonReturn)
    [NSWorkspace.sharedWorkspace openURL:destination];
  [NSApp terminate:nil];
}

- (void)failed:(NSString *)message automated:(BOOL)automated {
  if (automated) {
    fprintf(stderr, "INK_SETUP_FAILED %s\n", message.UTF8String);
    fflush(stderr);
    exit(1);
  }
  [self setBusy:NO status:@"未完成，请重试。"];
  [self presentError:message];
}

- (void)presentError:(NSString *)message {
  NSAlert *alert = [NSAlert new];
  alert.alertStyle = NSAlertStyleWarning;
  alert.messageText = @"未能完成安装";
  alert.informativeText = message;
  [alert addButtonWithTitle:@"好"];
  [alert runModal];
}

@end

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    NSApplication *application = NSApplication.sharedApplication;
    SetupController *controller = [SetupController new];
    application.delegate = controller;
    [application setActivationPolicy:NSApplicationActivationPolicyRegular];
    [application run];
  }
  return 0;
}
