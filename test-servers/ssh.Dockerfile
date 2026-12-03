FROM alpine:3.22
ARG KEX
RUN apk add --no-cache openssh-server && ssh-keygen -A \
 && printf "KexAlgorithms %s\nPasswordAuthentication no\nPermitRootLogin no\n" "$KEX" >> /etc/ssh/sshd_config
EXPOSE 22
CMD ["/usr/sbin/sshd", "-D", "-e"]
