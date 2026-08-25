<?php
session_start();
  require_once "includes/config.php";
  extract($_POST);
  $ip = $_SERVER["REMOTE_ADDR"];

  $admin = $con->prepare("select * from  admin where username = :username");
  $admin->execute([
     'username' => $username
    ]); 
  
  $admin_exe = $admin->fetch(PDO::FETCH_OBJ); 
  $db_password = $admin_exe->password;

  if(password_verify($password,$db_password)){
$_SESSION['user'] = $username;
      $_SESSION['type'] = 1;
      $_SESSION['user_id'] = $admin_exe->username;
      $_SESSION['login_id'] = $admin_exe->entry_id;

      $date = date("d-m-Y"); 
      $time =  date("h:i A");
      $time = $date." - ".$time;

      $insert_log = $con->query("INSERT INTO `alogs` (`admin_link`, `time`, `ip`) VALUES ('$admin_exe->entry_id', '$time', '$ip')");

      echo "<script>document.location.href='index.php'</script>";
  } else {
    echo "<script>document.location.href='login.php?err=pwd'</script>";
  }
  
  ?>