#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <spawn.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <netinet/in.h>
#include <servers/bootstrap.h>
#include <mach/mach.h>
extern char **environ;

/* All unexpected-success branches are finite and reap every child. A broken
 * policy must fail this test without leaking the very daemons it tests for. */
int main(int argc, char **argv) {
  if (argc > 1 && !strcmp(argv[1], "exec")) {
    if (setsid() < 0) { perror("setsid"); return 80; }
    execl(argv[0], argv[0], "after-exec", argc > 2 ? argv[2] : "", NULL);
    perror("exec"); return 81;
  }
  errno = 0;
  pid_t child = fork();
  if (child >= 0) {
    if (child == 0) {
      setsid();
      pid_t grandchild = fork();
      if (grandchild == 0) _exit(0);
      if (grandchild > 0) waitpid(grandchild, NULL, 0);
      _exit(0);
    }
    waitpid(child, NULL, 0);
    fputs("fork unexpectedly allowed\n", stderr); return 82;
  }
  if (errno != EPERM) { perror("fork unexpected errno"); return 83; }
  puts("fork denied before double-fork");
  char *args[] = { "/usr/bin/true", NULL };
  int result = posix_spawn(&child, args[0], NULL, NULL, args, environ);
  if (!result) { waitpid(child, NULL, 0); fputs("posix_spawn unexpectedly allowed\n", stderr); return 84; }
  if (result != EPERM) { fprintf(stderr, "posix_spawn errno=%d\n", result); return 85; }
  puts("posix_spawn denied");
  int fd = socket(AF_INET, SOCK_STREAM, 0);
  if (fd < 0) { perror("socket creation"); return 86; }
  struct sockaddr_in address = { .sin_family = AF_INET, .sin_port = htons(9), .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
  int connected = connect(fd, (struct sockaddr *)&address, sizeof(address));
  int network_error = errno; close(fd);
  if (connected == 0 || (network_error != EPERM && network_error != EACCES)) {
    fprintf(stderr, "network connect not denied by sandbox: result=%d errno=%d\n", connected, network_error); return 87;
  }
  puts("network denied");
  fd = socket(AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0) { perror("Unix socket creation"); return 90; }
  struct sockaddr_un unix_address = { .sun_family = AF_UNIX };
  if (argc <= 2 || strlen(argv[2]) >= sizeof(unix_address.sun_path)) return 92;
  strcpy(unix_address.sun_path, argv[2]);
  connected = connect(fd, (struct sockaddr *)&unix_address, sizeof(unix_address));
  network_error = errno; close(fd);
  if (connected == 0 || (network_error != EPERM && network_error != EACCES)) {
    fprintf(stderr, "Unix socket connect not denied by sandbox: result=%d errno=%d\n", connected, network_error); return 91;
  }
  puts("Unix socket denied");
  mach_port_t port = MACH_PORT_NULL;
  kern_return_t kr = bootstrap_look_up(bootstrap_port, "com.apple.cfprefsd.daemon", &port);
  if (kr == KERN_SUCCESS) { mach_port_deallocate(mach_task_self(), port); fputs("Mach lookup unexpectedly allowed\n", stderr); return 88; }
  if (kr != BOOTSTRAP_NOT_PRIVILEGED) { fprintf(stderr, "Mach lookup unexpected result=%d\n", kr); return 89; }
  puts("Mach lookup denied");
  if (argc > 1 && !strcmp(argv[1], "after-exec")) puts("setsid and exec preserved containment");
  return 0;
}
