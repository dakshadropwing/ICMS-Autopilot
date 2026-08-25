<?php
 include("../connection.php");	

  $uid=$_GET['id'];
 
 $qu="select * from  t_cust_details where f_cust_id='$uid'";
 $sq=mysql_query($qu);
 $ro=mysql_fetch_array($sq);
  $com=$ro['f_comp_name'];
  $comid=$ro['f_cust_id'];
 
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="javascript" src="ven_weit.js"></script>
<!--<script type="text/javascript" src="weit_retrive.js"> </script>-->

 

<script type="text/javascript">
function agree()
{
//alert("error");

zoneag = document.getElementById("ratemod").value;
//alert(zoneag);
document.getElementById("rehid").value = zoneag;

venag = document.getElementById("venmod").value;
//alert(venag);
document.getElementById("vehid").value = venag;

}

function agreement()
{
//alert("error");

zoneag = document.getElementById("rehid").value;

document.getElementById("ratemod").value = zoneag;

venag = document.getElementById("vehid").value;

document.getElementById("venmod").value = venag;

}
function MM_openBrWindow(theURL,winName,features) { //v2.0
  window.open(theURL,winName,features);
}
</script>
<body onLoad="agreement();">
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"><?php include("session_making.php");?></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Agreement Modify Entry </span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
          <table width="66%" height="292" border="0" cellpadding="0" cellspacing="0">
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
              <td align="left" valign="middle" class="formtxt">Company Name</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="comname" type="text" id="comname" size="15" value="<?php echo $com;?>" readonly>
                <input name="comid" type="hidden" id="comid" size="7" value="<?php echo $comid;?>">
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
              <td height="30" align="left" valign="middle" class="formtxt">Vendor Name</td>
              <td width="51%" height="30" align="left" valign="middle"><label>
                <select name="venmod" id="venmod" >
                  <option value="select" selected>-[select]-</option>
                  <?php
						$qry="select * from t_vendor_details";
						$sql=mysql_query($qry);
							while($rows=mysql_fetch_array($sql))
							{
							$name=$rows['f_vendor'];
							$id=$rows['f_vendor_id'];
							echo "<option value='$id'>$name</option>";												
							}
                    ?>
                </select>
                <input name="vehid" type="hidden" id="vehid" size="7" value="<?php echo $_POST['venmod'];?>">
              </label></td>
            </tr>
            <tr>
              <td width="25%" height="30" align="left" valign="middle"><label></label></td>
              <td width="24%" height="30" align="left" valign="middle"><span class="formtxt">Rate By</span></td>
              <td width="51%" height="30" align="left" valign="middle"><label>
                <select name="ratemod" id="ratemod" onChange="agree();">
                  <option value="select" selected>-[select]-</option>
                  <option value="Zone">Zone</option>
                  <option value="Special">Special</option>
                </select>
                <input name="rehid" type="hidden" id="rehid" size="7" value="<?php echo $_POST['ratemod'];?>">
              </label></td>
            </tr>
            <tr>
              <td height="5" colspan="3" align="center" valign="middle">&nbsp;</td>
            </tr>
            <tr>
              <td height="30" colspan="3" align="center" valign="middle"><label>
                <input type="submit" name="agmod" id="agmod" value="show">
              </label></td>
            </tr>
            <tr>
              <td height="67" colspan="3" align="center" valign="middle"><?php
								 if(isset($_REQUEST['agmod']))
								    { 
									//echo "hi";
									  echo  $vend=$_POST['venmod'];
										echo $rby=$_POST['ratemod'];
								 
								      if($rby=="Zone")
									   {
									    
										 $raqry="select * from  t_rate_details where f_venid='$vend' AND f_rateby='$rby'";
                                         $raq=mysql_query($raqry);
                                         $rarw=mysql_fetch_array($raq);
										 $raid=$rarw['f_rateid'];
										
										 
										 /*$zoqry="select * from  t_zone_details where f_rateid='$raid'";
                                         $zoq=mysql_query($zoqry);
										 $zonum=mysql_fetch_array($zoq);
										 
									     $raqry="select * from  t_agri_details where f_venid='$vend' AND f_rateby='$rby'";
                                         $raq=mysql_query($raqry);
                                         $rarw=mysql_fetch_array($raq);
										 $raid=$rarw['f_rateid'];*/
										
										 
										 $zoqry="select * from  t_zone_details where f_rateid='$raid'";
                                         $zoq=mysql_query($zoqry);
										 $zonum=mysql_num_rows($zoq);
										 if($zonum>0)
										 {
								 ?>
                  <table width="280" border="0" cellpadding="0" cellspacing="0" bordercolor="#0000FF" id="wet">
                    <tr>
                      <td width="62" height="30" class="tttxp">Sl no </td>
                      <td width="123" class="tttxp">Zone</td>
                      <td class="tttxp">price</td>
                    </tr>
                    <tr>
                      <?php 
                                        $i=1;
                                        while($zorw=mysql_fetch_array($zoq))
										{ //echo "hi";
										     $zoname=$zorw['f_zone'];
											 $zoid=$zorw['f_zoid'];
                                        
                                        ?>
                      <td height="35" align="center" valign="middle" class="tttxpp"><?php echo $i;?></td>
                      <td height="35" align="center" valign="middle" class="tttxpp"><?php echo $zoname;?></td>
                      <!-- onClick="window.open('admin_volume_details_edit.php?id=<?php// echo $v1; ?>','myExample4','width=550,height=550 ,scrollbars=1,status=1,resizable=1');"-->
                      <td height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('agree_rate_modify.php?id=<?php echo $_REQUEST['agvendor'];?> && id2=<?php echo $zoname;?> && id3=<?php echo $idd;?>','RateModify','width=700,height=600')"></a></td>
                      <td width="1" height="35" align="center" valign="middle"></td>
                    </tr>
                    <?php 
									     $i++;
									 }
									 ?>
                  </table>
                <?php
								       }
									  }
								 ?>
              </td>
            </tr>
            <tr>
              <td height="10" colspan="2" align="left" valign="middle">&nbsp;</td>
              <td height="10" align="right" valign="middle">&nbsp;</td>
            </tr>
            <tr>
              <td height="30" colspan="3" align="center" valign="middle"><?php 
								 if($rby=="Special")
								     {
									     $raqry="select * from  t_rate_details where f_venid='$vend' AND f_rateby='$rby'";
                                         $raq=mysql_query($raqry);
                                         $rarw=mysql_fetch_array($raq);
										 $raid=$rarw['f_rateid'];
										
										 
										 $coqry="select * from  t_country where f_rateid='$raid'";
                                         $coq=mysql_query($coqry);
										 $conum=mysql_num_rows($coq);
										 if($conum>0)
										 {
								 ?>
                  <table width="63%" border="0" cellspacing="0" cellpadding="0">
                    <tr>
                      <td width="33%" height="30" align="left" valign="middle" class="formtxth">Sl.No</td>
                      <td width="35%" height="30" align="left" valign="middle" class="formtxth">Country</td>
                      <td height="30" align="left" valign="middle" class="formtxth">Price</td>
                    </tr>
                    <tr>
                      <?php 
                                        $j=1;
                                        while($corw=mysql_fetch_array($coq))
										{ //echo "hi";
										     $coname=$corw['f_country'];
											 $coid=$corw['f_counid'];
                                        
                                        ?>
                      <td height="35" align="left" valign="middle"><?php echo $j;?></td>
                      <td height="35" align="left" valign="middle"><?php echo $coname;?>
                          <label> </label></td>
                      <td height="35" align="left" valign="middle"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('agree_coun_price_edit.php?id=<?php echo $idd; ?> && id2=<?php echo $_REQUEST['agvendor'];?>&& id3=<?php echo $coid;?>','CountryRate','width=700,height=600')" ></td>
                      </tr>
                    <?php 
									     $j++;
									 }
									 ?>
                  </table>
                <?php 
								     }
									 }
								 }
								 ?>
              </td>
            </tr>
            <tr>
              <td height="30" colspan="3" align="center" valign="middle"><?php echo $res;?></td>
            </tr>
            <tr>
              <td height="30" colspan="3" align="center" valign="middle"><label></label></td>
            </tr>
          </table>
                </form>
        </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result1;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
<a></a>
</body>
</html>
