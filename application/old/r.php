<?php
session_start();
 $cid=$_GET["c"];
 
 header("Location: http://web.samedayexpress.in/page/Customer/Accounts/?cid=$cid");
                        $_SESSION['uid'] = "1";
                        $_SESSION['username'] ="admin";
                        $_SESSION['email'] = "admin@admin.com";
                        $_SESSION['role'] ="employee";
                        $_SESSION['company'] ="1";
die();
?>