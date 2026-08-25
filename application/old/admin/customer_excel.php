<?php
@session_start();
include('../connection.php');
@header('Content-Type: application/vnd.ms-excel; charset=iso-8859-1');
@header("Content-Disposition: attachment; filename=\"EmployeeReport.xls\"");
$search = $_SESSION['qry2'];
 ?>
<?php 
					$search_qry=mysql_query($search);
					$rw=mysql_num_rows($search_qry);
					if($rw!="0")
					{
  					?>
                    <link href="stylesheet.css" rel="stylesheet" type="text/css">

                    <table width="100%" border="0" align="center" cellpadding="0" cellspacing="0" id="cus">
                      <tr>
                        <td align="center" valign="top"><table width="98%" border="0" align="center" cellpadding="0" cellspacing="0"  style="border:1px #666666 solid;">
  <td height="180" colspan="9" align="center" valign="top" class="formtxt"><!--<img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center">--><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
                                363,PANTHEON ROAD<br>
                                NEAR CO OPTEX<br>
                                EGMORE CHENNAI-600008<br>
                                PH:43508196/45508124<br>
	  </span> </td>
  </tr><tr>
    <td height="30" colspan="9" align="center" valign="top" class="formtxt"><hr/></td>
  </tr>
  <tr>
    <td width="164" align="center" valign="top" class="formtxt">Sl.No</td>
    <td width="164" height="30" align="center" valign="top" class="formtxt">Customer</td>
    <td width="166" height="30" align="center" valign="top" class="formtxt">Company</td>
    <td width="207" height="30" align="center" valign="top" class="formtxt">Address</td>
    <td width="237" height="30" align="center" valign="top" class="formtxt">Phone</td>
    <td width="261" height="30" align="center" valign="top" class="formtxt">Mail</td>
    <td width="191" height="30" align="center" valign="top" class="formtxt">Agreement Date</td>
    <td width="158" align="center" valign="top" class="formtxt">Valid from</td>
    <td width="134" align="center" valign="top" class="formtxt">Valid Upto</td>
    <!--<td width="13%" align="center" valign="top" class="formtxt">View</td>-->
  </tr>
  <?php
			
			    $rr=1;
				while($rows=mysql_fetch_array($search_qry))
				{	
				extract($rows);	
				$rrr=$rr++;
				$cuname=$rows['f_cust_name'];
				$company=$rows['f_comp_name'];
				$addr=$rows['f_address'];
				$pho=$rows['f_phone'];
				$mail=$rows['f_mail'];
				$dat=$rows['f_agree_date'];
				$valup=$rows['f_valid_from'];
				$valto=$rows['f_valid_upto'];
			     $cid=$rows['f_cust_id'];
			?>
  <tr>
    <td width="164" align="center" valign="middle" class="tttxppp"><?php echo $rrr;?></td>
    <td width="164" height="30" align="center" valign="middle" class="tttxppp"><?php echo $cuname;?></td>
    <td width="166" height="30" align="center" valign="middle" class="tttxppp"><?php echo $company;?></td>
    <td width="207" height="30" align="center" valign="middle" class="tttxppp"><?php echo $addr;?></td>
    <td width="237" height="30" align="center" valign="middle" class="tttxppp"><?php echo $pho;?></td>
    <td width="261" height="30" align="center" valign="middle" class="tttxppp"><?php echo $mail;?></td>
    <td width="191" height="30" align="center" valign="middle" class="tttxppp"><?php echo $dat;?></td>
    <td width="158" height="30" align="center" valign="middle" class="tttxppp"><?php echo $valup;?></td>
    <td width="134" height="30" align="center" valign="middle" class="tttxppp"><?php echo $valto;?></td>
    <?php /*?><td height="30" align="center" valign="middle"><a href="customer_report1.php?id=<?php echo $cid; ?>" class="gr" >View</a></td><?php */?>
  </tr>
  <?php
			
			}
			?>
                        </table></td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top"><?php
                        }
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }
                                                ?></td>
                      </tr>
                     
                    </table>
</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle">
           <input type="submit" name="back" id="back" value="Back" onClick="javascript: history.go(-1)" /></td>
       </tr>      
       </table>         