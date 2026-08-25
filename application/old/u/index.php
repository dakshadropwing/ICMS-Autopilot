<?php
$servername = "samedayexpress.in";
$username = "xcellentnew";
$password = "Thileepbe@7";
$dbname = "xcellentnew";


$conn = mysqli_connect($servername, $username, $password, $dbname) or die("Connection failed: " . mysqli_connect_error());
date_default_timezone_set('Asia/Calcutta');
/* check connection */
if (mysqli_connect_errno()) {
    printf("Connect failed: %s\n", mysqli_connect_error());
    exit();
}



$val=  explode('?', $_SERVER['REQUEST_URI'], 2)[1];

 $sql="select `url` from urlshort where `query`='$val' LIMIT 1  ";
 echo $sql;
        $result = $conn->query($sql);
                                    if ($result->num_rows > 0) {
                                       while($row = $result->fetch_assoc()) {
                                           $redirect =$row["url"];
                                         //   $redirect="http://uniexcourierandcargo.com/feedback.php?na"
                                       }
                                    }else{
                                        $redirect ="http://uniexcourierandcargo.com/feedback.php";
                                    }
                            echo $redirect; 
                                    header("Location: $redirect");
die();