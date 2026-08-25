<?php
if(!isset($_SESSION['user']) || $_SESSION['type'] != 1){
header("Location: login.php?err=timeout");
exit();
}
?>